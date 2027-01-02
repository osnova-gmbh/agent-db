import {
  isCaseGraph,
  isCapabilityGrantPage,
  isModuleReadiness,
  isMessageRead,
  isPaginated,
} from './operation-rules.mjs';

function pyLiteral(value) {
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  if (typeof value === 'string') return `'${value.replace(/'/g, "\\'")}'`;
  if (value === null) return 'None';
  return String(value);
}

function schemaToPyType(schema, registry, stack = new Set()) {
  if (!schema) return 'Any';
  if (schema.$ref) return schema.$ref.replace('#/components/schemas/', '');
  if (schema.const !== undefined) return `Literal[${pyLiteral(schema.const)}]`;
  if (schema.enum?.length) {
    return `Literal[${schema.enum.map((value) => pyLiteral(value)).join(', ')}]`;
  }
  if (schema.oneOf?.length) {
    return [...new Set(schema.oneOf.map((entry) => schemaToPyType(entry, registry, stack)))].join(
      ' | ',
    );
  }
  if (schema.type === 'array') {
    const item = schema.items ? schemaToPyType(schema.items, registry, stack) : 'Any';
    return `list[${item}]`;
  }
  if (schema.type === 'object' || schema.properties) {
    return 'dict[str, Any]';
  }
  switch (schema.type) {
    case 'string':
      return 'str';
    case 'integer':
      return 'int';
    case 'number':
      return 'float';
    case 'boolean':
      return 'bool';
    case 'null':
      return 'None';
    default:
      return 'Any';
  }
}

export function buildPythonTypeAliases(schemaRegistry, schemaNames) {
  return schemaNames
    .filter((name) => name !== 'AgentDbError')
    .sort((a, b) => {
      // Union aliases execute at import time; define their dataclasses first.
      const alias = (name) => Boolean(schemaRegistry[name].oneOf?.length);
      return Number(alias(a)) - Number(alias(b)) || a.localeCompare(b);
    })
    .map((name) => {
      const schema = schemaRegistry[name];
      if (schema.oneOf?.length) {
        return `${name} = ${schemaToPyType(schema, schemaRegistry)}`;
      }
      if (schema.type === 'object' && schema.properties) {
        const required = new Set(schema.required ?? []);
        const requiredFields = [];
        const optionalFields = [];
        for (const [field, value] of Object.entries(schema.properties)) {
          const pyType = schemaToPyType(value, schemaRegistry);
          if (required.has(field)) {
            requiredFields.push(
              `    ${field}: ${pyType}${field === 'token' ? ' = field(repr=False)' : ''}`,
            );
          } else {
            optionalFields.push(`    ${field}: ${pyType} | None = None`);
          }
        }
        const fields = [...requiredFields, ...optionalFields];
        return `@dataclass(frozen=True)\nclass ${name}:\n${fields.length ? fields.join('\n') : '    pass'}\n`;
      }
      return `${name} = ${schemaToPyType(schema, schemaRegistry)}`;
    })
    .join('\n\n');
}

export function buildPythonDecodeBlock(schemaRegistry, schemaNames) {
  const dataclassNames = schemaNames
    .filter((name) => name !== 'AgentDbError')
    .filter((name) => {
      const schema = schemaRegistry[name];
      return !schema.oneOf?.length && schema.type === 'object' && schema.properties;
    })
    .sort();
  return `_DATACLASS_BY_NAME: dict[str, type] = {
${dataclassNames.map((name) => `    '${name}': ${name},`).join('\n')}
}


def _decode(value: Any, type_name: str) -> Any:
    cls = _DATACLASS_BY_NAME.get(type_name)
    if cls is None:
        return value
    if not isinstance(value, dict):
        raise AgentDbProtocolError('AgentDb response does not match its contract')
    decoded: dict[str, Any] = {}
    for key, field_type in cls.__annotations__.items():
        if key not in value:
            continue
        raw = value[key]
        if raw is None and ' | None' in field_type:
            decoded[key] = None
            continue
        inner = field_type.replace(' | None', '')
        if inner.startswith('list['):
            item_type = inner[5:-1]
            if isinstance(raw, list):
                decoded[key] = [_decode(item, item_type) for item in raw]
            else:
                decoded[key] = raw
        elif inner in _DATACLASS_BY_NAME:
            decoded[key] = _decode(raw, inner)
        else:
            decoded[key] = raw
    try:
        return cls(**decoded)
    except (TypeError, ValueError):
        raise AgentDbProtocolError('AgentDb response does not match its contract') from None
`;
}

export function pythonMethodSignature(operation) {
  const args = ['self'];
  if (operation.request) args.push(`body: ${operation.request}`);
  const pathParams = [...operation.path.matchAll(/\{([a-zA-Z]+)\}/g)].map((match) => match[1]);
  for (const param of pathParams) args.push(`${param}: str`);
  if (isModuleReadiness(operation)) args.push('installationId: str');
  if (isPaginated(operation)) {
    args.push('limit: int | None = None', 'after: str | None = None');
    if (isCaseGraph(operation)) {
      args.push('edgeLimit: int | None = None', 'edgeAfter: str | None = None');
    }
    if (!isCapabilityGrantPage(operation)) args.push('purpose: str | None = None');
  }
  if (operation.auth !== 'public') args.push('options: AgentDbRequestOptions | None = None');
  return `    def ${operation.operationId}(${args.join(', ')}) -> ${operation.response}:`;
}

function pythonPathFormat(path) {
  return path.replace(/\{([a-zA-Z]+)\}/g, '{$1}');
}

export function buildPythonMethod(operation) {
  if (operation.operationId === 'acceptMessage') {
    return `${pythonMethodSignature(operation)}
        import re
        fields = body.input
        if not isinstance(fields, dict) or set(fields) != {'suite', 'recipientKey', 'kem', 'ciphertext', 'tag', 'signature'} or fields['suite'] != 'agentdb-message-v1/X25519MLKEM768/ML-DSA-65/ChaCha20-Poly1305':
            raise ValueError('Encrypted message required')
        for name, size in [('recipientKey', 43), ('kem', 1494), ('ciphertext', None), ('tag', 22), ('signature', 4412)]:
            if not isinstance(fields[name], str) or not re.fullmatch('[A-Za-z0-9_-]+', fields[name]) or (size and len(fields[name]) != size):
                raise ValueError('Invalid encrypted message')
        return _decode(self._request('POST', "/v1/messages", body, 'client', options), 'MessageTask')`;
  }
  if (isMessageRead(operation)) {
    const list = operation.operationId === 'listMessages';
    const path = list
      ? JSON.stringify(operation.path)
      : `self._path(${JSON.stringify(operation.path)}, taskId=taskId)`;
    const args = list ? '' : 'taskId: str, ';
    const pagination = list ? ', limit: int | None = None, after: str | None = None' : '';
    return `    def ${operation.operationId}(self, ${args}recipientId: str${pagination}, options: AgentDbRequestOptions | None = None) -> ${operation.response}:
        params: dict[str, str] = {'recipientId': recipientId}
${list ? "        if limit is not None:\n            params['limit'] = str(limit)\n        if after is not None:\n            params['after'] = after\n" : ''}        return _decode(self._request('GET', ${path}, None, '${operation.auth}', options, params=params), '${operation.response}')`;
  }
  if (operation.responseContentType === 'application/octet-stream') {
    const params = [...operation.path.matchAll(/\{([a-zA-Z]+)\}/g)].map((match) => match[1]);
    return `    def ${operation.operationId}(self, ${params.map((p) => p + ': str').join(', ')}, options: AgentDbRequestOptions | None = None) -> bytes:
        return self._request('GET', self._path(${JSON.stringify(operation.path)}, ${params.map((p) => p + '=' + p).join(', ')}), None, '${operation.auth}', options, response_binary=True)`;
  }
  if (operation.requestContentType === 'application/octet-stream') {
    const pathParams = [...operation.path.matchAll(/\{([a-zA-Z]+)\}/g)].map((match) => match[1]);
    const formatArgs = pathParams.map((param) => `${param}=${param}`).join(', ');
    const pathExpr =
      pathParams.length > 0
        ? `self._path(${JSON.stringify(pythonPathFormat(operation.path))}${formatArgs ? `, ${formatArgs}` : ''})`
        : JSON.stringify(operation.path);
    const args = ['self', 'body: bytes', ...pathParams];
    if (operation.auth !== 'public') args.push('options: AgentDbRequestOptions | None = None');
    return `    def ${operation.operationId}(${args.join(', ')}) -> ${operation.response}:
        return _decode(self._request('${operation.method}', ${pathExpr}, body, '${operation.auth}', ${operation.auth === 'public' ? 'None' : 'options'}, content_type='application/octet-stream'), '${operation.response}')`;
  }
  const pathParams = [...operation.path.matchAll(/\{([a-zA-Z]+)\}/g)].map((match) => match[1]);
  const formatArgs = pathParams.map((param) => `${param}=${param}`).join(', ');
  const pathExpr =
    pathParams.length > 0
      ? `self._path(${JSON.stringify(pythonPathFormat(operation.path))}${formatArgs ? `, ${formatArgs}` : ''})`
      : JSON.stringify(operation.path);
  const bodyArg = operation.request ? 'body' : 'None';
  const optionsArg = operation.auth === 'public' ? 'None' : 'options';
  const emptyStatusArg = operation.emptyStatus ? `, empty_status=${operation.emptyStatus}` : '';
  const returnType = operation.emptyStatus ? `${operation.response} | None` : operation.response;
  const queryBlock = isPaginated(operation)
    ? `        params: dict[str, str] = {}
        if limit is not None:
            params['limit'] = str(limit)
        if after is not None:
            params['after'] = after
${isCaseGraph(operation) ? "        if edgeLimit is not None:\n            params['edgeLimit'] = str(edgeLimit)\n        if edgeAfter is not None:\n            params['edgeAfter'] = edgeAfter" : ''}
${isCapabilityGrantPage(operation) ? '' : "        if purpose is not None:\n            params['purpose'] = purpose"}
        return _decode(self._request('${operation.method}', ${pathExpr}, ${bodyArg}, '${operation.auth}', ${optionsArg}, params=params), '${operation.response}')`
    : isModuleReadiness(operation)
      ? `        return _decode(self._request('${operation.method}', ${pathExpr}, ${bodyArg}, '${operation.auth}', ${optionsArg}, params={'installationId': installationId}), '${operation.response}')`
      : operation.emptyStatus
        ? `        result = self._request('${operation.method}', ${pathExpr}, ${bodyArg}, '${operation.auth}', ${optionsArg}${emptyStatusArg})
        return None if result is None else _decode(result, '${operation.response}')`
        : `        return _decode(self._request('${operation.method}', ${pathExpr}, ${bodyArg}, '${operation.auth}', ${optionsArg}), '${operation.response}')`;
  const baseArgs = [];
  if (operation.request) baseArgs.push('body');
  baseArgs.push(...pathParams);
  if (operation.auth !== 'public') baseArgs.push('options');
  return `    def ${operation.operationId}(self${baseArgs.length ? ', ' : ''}${[
    operation.request ? `body: ${operation.request}` : null,
    ...pathParams.map((param) => `${param}: str`),
    isModuleReadiness(operation) ? 'installationId: str' : null,
    isPaginated(operation)
      ? isCaseGraph(operation)
        ? 'limit: int | None = None, after: str | None = None, edgeLimit: int | None = None, edgeAfter: str | None = None, purpose: str | None = None'
        : isCapabilityGrantPage(operation)
          ? 'limit: int | None = None, after: str | None = None'
          : 'limit: int | None = None, after: str | None = None, purpose: str | None = None'
      : null,
    operation.auth !== 'public' ? 'options: AgentDbRequestOptions | None = None' : null,
  ]
    .filter(Boolean)
    .join(', ')}) -> ${returnType}:
${queryBlock}`;
}
