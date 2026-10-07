"""Verify the generated candidate preserves versioned package semantics."""

from __future__ import annotations

import os
import sys
import unittest
from pathlib import Path

sys.path.insert(
    0,
    os.environ.get(
        "AGENTDB_CANONICAL_TEST_ROOT", str(Path(__file__).resolve().parents[1] / "python-canonical")
    ),
)

from agentdb_client.models.module_catalog import ModuleCatalog


class SemanticCatalogTests(unittest.TestCase):
    def test_typed_semantic_contract_round_trip(self) -> None:
        semantic = {
            "formatVersion": 1,
            "source": {
                "modelKey": "test.source-model",
                "modelVersion": "1.0.0",
                "sha256": "a" * 64,
            },
            "constraints": [
                {
                    "id": "state.enum",
                    "kind": "enum",
                    "sourcePointer": "/properties/state/enum",
                },
                {
                    "id": "date.calendar",
                    "kind": "date",
                    "sourcePointer": "/properties/date/calendar",
                },
            ],
            "structural": [
                {
                    "constraintId": "state.enum",
                    "exportKey": "records.validate",
                    "schema": "input",
                    "assertionPointer": "/properties/state/enum",
                    "expected": ["approved", "rejected"],
                }
            ],
            "omissions": [
                {
                    "constraintId": "date.calendar",
                    "reason": "validation_query",
                    "enforcementExportKey": "records.validate",
                    "ruleId": "date.calendar.v1",
                }
            ],
            "validationQuery": {"exportKey": "records.validate"},
        }
        payload = {
            "formatVersion": 1,
            "resources": [],
            "packageContracts": [
                {
                    "moduleKey": "test.semantic-module",
                    "moduleVersion": "1.0.0",
                    "artifactSha256": "b" * 64,
                    "contractKind": "package_semantic_v1",
                    "structuralDialect": "agentdb-assertion-v1",
                    "semanticContract": semantic,
                }
            ],
        }
        catalog = ModuleCatalog.from_dict(payload)
        assert catalog is not None
        self.assertEqual(catalog.package_contracts[0].semantic_contract.source.model_key, "test.source-model")
        self.assertEqual(catalog.to_dict(), payload)

    def test_legacy_catalog_has_empty_package_contracts(self) -> None:
        payload = {"formatVersion": 1, "resources": [], "packageContracts": []}
        self.assertEqual(ModuleCatalog.from_dict(payload).to_dict(), payload)


if __name__ == "__main__":
    unittest.main()
