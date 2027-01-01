"""Property/fuzz tests for the canonical Python client's pure request/response logic.

Run with: python -m pytest clients/python-canonical-property-tests
Requires `hypothesis` and an installed `agentdb_client`. The profile is derandomized
so every run explores the same examples and cannot flake.
"""

from __future__ import annotations

import datetime
import json
import os
import sys
import uuid
from pathlib import Path
from urllib.parse import parse_qsl, quote, unquote

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

sys.path.insert(
    0,
    os.environ.get(
        "AGENTDB_CANONICAL_TEST_ROOT", str(Path(__file__).resolve().parents[1] / "python-canonical")
    ),
)

from agentdb_client import ApiClient, Configuration  # noqa: E402
from agentdb_client.exceptions import (  # noqa: E402
    ApiException,
    BadRequestException,
    ConflictException,
    ForbiddenException,
    NotFoundException,
    ServiceException,
    UnauthorizedException,
    UnprocessableEntityException,
    _SENSITIVE_HEADER_NAMES,
    render_path,
)

settings.register_profile(
    "agentdb-ci",
    max_examples=200,
    derandomize=True,
    deadline=None,
    suppress_health_check=[HealthCheck.too_slow],
)
settings.load_profile("agentdb-ci")

HOST = "http://agentdb.invalid"
CLIENT = ApiClient(Configuration(host=HOST))

text = st.text(max_size=40)
scalars = st.one_of(st.none(), st.booleans(), st.integers(), st.text(max_size=20))
json_values = st.recursive(
    scalars,
    lambda inner: st.one_of(
        st.lists(inner, max_size=4), st.dictionaries(st.text(max_size=8), inner, max_size=4)
    ),
    max_leaves=12,
)


class FakeResponse:
    def __init__(self, status: int, data: bytes = b"", headers: dict | None = None) -> None:
        self.status = status
        self.reason = "reason"
        self.data = data
        self._headers = headers or {}

    def getheaders(self):
        return self._headers


# --- URL / segment escaping -------------------------------------------------


@given(segment=text)
def test_path_param_is_a_single_escaped_segment(segment: str) -> None:
    _, url, *_ = CLIENT.param_serialize("GET", "/v1/things/{id}", path_params={"id": segment})
    assert url.startswith(f"{HOST}/v1/things/")
    tail = url[len(f"{HOST}/v1/things/") :]
    assert "/" not in tail and "?" not in tail and "#" not in tail and " " not in tail
    assert unquote(tail) == segment


@given(segment=text)
def test_path_traversal_and_separators_never_survive(segment: str) -> None:
    _, url, *_ = CLIENT.param_serialize("GET", "/v1/{a}/x", path_params={"a": segment})
    assert url.count("/") == HOST.count("/") + 3
    assert "\n" not in url and "\r" not in url


@given(value=st.uuids())
def test_uuid_path_params_serialize_canonically(value: uuid.UUID) -> None:
    _, url, *_ = CLIENT.param_serialize("GET", "/v1/{id}", path_params={"id": value})
    assert url == f"{HOST}/v1/{value}"


@given(params=st.dictionaries(st.from_regex(r"[a-z][a-z0-9_]{0,10}", fullmatch=True), text, max_size=5))
def test_query_values_round_trip_through_url_encoding(params: dict[str, str]) -> None:
    query = CLIENT.parameters_to_url_query(params, None)
    if not params:
        assert query == ""
        return
    parsed = parse_qsl(query, keep_blank_values=True)
    assert dict(parsed) == params
    assert len(parsed) == len(params)
    assert "\n" not in query and " " not in query


@given(value=st.one_of(st.booleans(), st.integers(), st.floats(allow_nan=False, allow_infinity=False)))
def test_query_scalars_render_predictably(value: object) -> None:
    query = CLIENT.parameters_to_url_query({"k": value}, None)
    expected = str(value).lower() if isinstance(value, bool) else str(value)
    assert query == f"k={quote(expected)}"


@given(values=st.lists(st.text(alphabet=st.characters(blacklist_characters=",| \t"), max_size=8), max_size=5))
def test_collection_formats(values: list[str]) -> None:
    multi = CLIENT.parameters_to_url_query({"k": values}, {"k": "multi"})
    assert [v for _, v in parse_qsl(multi, keep_blank_values=True)] == values
    csv = CLIENT.parameters_to_tuples({"k": values}, {"k": "csv"})
    assert csv == [("k", ",".join(values))]
    pipes = CLIENT.parameters_to_tuples({"k": values}, {"k": "pipes"})
    assert pipes == [("k", "|".join(values))]
    assert CLIENT.parameters_to_tuples({"k": values}, {"k": "ssv"}) == [("k", " ".join(values))]
    assert CLIENT.parameters_to_tuples({"k": values}, {"k": "tsv"}) == [("k", "\t".join(values))]
    assert CLIENT.parameters_to_tuples({"k": values}, {"k": "multi"}) == [("k", v) for v in values]


@given(params=st.dictionaries(text, text, max_size=4))
def test_parameters_without_collection_format_pass_through(params: dict[str, str]) -> None:
    assert CLIENT.parameters_to_tuples(params, None) == list(params.items())


# --- Request validation / serialization -------------------------------------


@given(value=json_values)
def test_sanitize_is_identity_on_json_values_and_idempotent(value: object) -> None:
    once = CLIENT.sanitize_for_serialization(value)
    assert once == value
    assert CLIENT.sanitize_for_serialization(once) == once
    json.dumps(once)


@given(value=st.datetimes(timezones=st.just(datetime.timezone.utc)))
def test_sanitize_datetimes_are_iso8601(value: datetime.datetime) -> None:
    rendered = CLIENT.sanitize_for_serialization({"at": value, "on": value.date()})
    assert rendered == {"at": value.isoformat(), "on": value.date().isoformat()}
    assert datetime.datetime.fromisoformat(rendered["at"]) == value


@given(value=st.uuids())
def test_sanitize_uuid_is_string(value: uuid.UUID) -> None:
    assert CLIENT.sanitize_for_serialization([value, (value,)]) == [str(value), (str(value),)]


@given(body=json_values, method=st.sampled_from(["GET", "POST", "PUT", "DELETE"]))
def test_param_serialize_never_mutates_the_host_and_keeps_body(body: object, method: str) -> None:
    got_method, url, headers, got_body, _ = CLIENT.param_serialize(method, "/v1/x", body=body)
    assert got_method == method
    assert url == f"{HOST}/v1/x"
    assert got_body == body
    assert "User-Agent" in headers


@given(value=text)
def test_header_params_are_sanitized_and_defaults_win_in_conflict(value: str) -> None:
    _, _, headers, _, _ = CLIENT.param_serialize(
        "GET", "/v1/x", header_params={"X-Custom": value, "User-Agent": "override"}
    )
    assert headers["X-Custom"] == value
    assert headers["User-Agent"] == CLIENT.user_agent


def first_json_or_first(items: list[str]) -> str | None:
    if not items:
        return None
    return next((item for item in items if "json" in item.lower()), items[0])


@given(
    accepts=st.lists(
        st.sampled_from(["application/json", "text/plain", "application/xml", "Application/JSON-patch+json"]),
        max_size=4,
    )
)
def test_select_header_accept(accepts: list[str]) -> None:
    assert CLIENT.select_header_accept(accepts) == first_json_or_first(accepts)


@given(
    types=st.lists(
        st.sampled_from(["application/json", "text/plain", "application/json-patch+json", "TEXT/JSON"]),
        max_size=4,
    )
)
def test_select_header_content_type(types: list[str]) -> None:
    assert CLIENT.select_header_content_type(types) == first_json_or_first(types)


# --- Error parsing / response bounds -----------------------------------------

EXPECTED = {
    400: BadRequestException,
    401: UnauthorizedException,
    403: ForbiddenException,
    404: NotFoundException,
    409: ConflictException,
    422: UnprocessableEntityException,
}


def raised(status: int, body: bytes = b"", headers: dict | None = None) -> ApiException:
    try:
        ApiException.from_response(http_resp=FakeResponse(status, body, headers), body=None, data=None)
    except ApiException as exc:
        return exc
    raise AssertionError("from_response must always raise")


@given(status=st.integers(min_value=100, max_value=599))
def test_every_status_maps_to_exactly_one_exception_class(status: int) -> None:
    exc = raised(status)
    assert exc.status == status
    if status in EXPECTED:
        assert type(exc) is EXPECTED[status]
    elif 500 <= status <= 599:
        assert type(exc) is ServiceException
    else:
        assert type(exc) is ApiException


@given(status=st.integers(min_value=-1000, max_value=1000))
def test_service_class_boundaries_are_exact(status: int) -> None:
    exc = raised(status)
    assert isinstance(exc, ServiceException) == (500 <= status <= 599)


@given(body=st.binary(max_size=200))
def test_body_decoding_never_raises_and_str_never_leaks_it(body: bytes) -> None:
    exc = raised(500, body)
    rendered = str(exc)
    assert repr(exc) == rendered
    try:
        decoded = body.decode("utf-8")
    except UnicodeDecodeError:
        assert exc.body is None
    else:
        assert exc.body == decoded
        if len(decoded.strip()) >= 4 and decoded not in "(500)Reason:HTTP response headers body":
            assert decoded not in rendered


@given(
    secret=st.text(alphabet="abcdef0123456789", min_size=12, max_size=40),
    name=st.sampled_from(sorted(_SENSITIVE_HEADER_NAMES)),
    upper=st.booleans(),
)
def test_sensitive_headers_are_always_redacted(secret: str, name: str, upper: bool) -> None:
    header = name.upper() if upper else name
    exc = raised(401, b"x", {header: secret, "X-Request-Id": "req-1"})
    rendered = str(exc)
    assert secret not in rendered
    assert "req-1" in rendered


@given(path=st.lists(st.one_of(st.integers(min_value=0, max_value=50), st.text(alphabet="abc", max_size=5)), max_size=6))
def test_render_path_shape(path: list[object]) -> None:
    rendered = render_path(path)
    assert rendered == "".join(f"[{p}]" if isinstance(p, int) else f"['{p}']" for p in path)
