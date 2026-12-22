// Custom verification client: connects to the built mcp-server dist over stdio,
// lists tools and exercises them against the live AiderDesk REST API.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const serverPath = process.env.MCP_SERVER_PATH || new URL('../dist/index.js', import.meta.url).pathname;
const projectDir = process.env.VERIFY_PROJECT_DIR || '/home/wladimiiir/Projects/aider-desk';

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [serverPath, projectDir],
  env: { ...process.env, AIDER_DESK_API_BASE_URL: process.env.AIDER_DESK_API_BASE_URL || 'http://localhost:24337/api' },
});

const client = new Client({ name: 'mcp-server-verify-client', version: '0.1.0' });
await client.connect(transport);

const assert = (cond, msg) => {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exitCode = 1;
  } else {
    console.log(`PASS: ${msg}`);
  }
};

const text = (res) => JSON.parse(res.content[0].text);

// 1. Tool discovery - schemas must be generated from zod v4 raw shapes
const tools = await client.listTools();
const names = tools.tools.map((t) => t.name);
assert(names.length >= 11, `listTools returns ${names.length} tools`);
assert(names.includes('run_prompt') && names.includes('list_tasks'), 'expected tools present');
const expected = ['list_tasks', 'create_task', 'get_task', 'add_context_file', 'drop_context_file', 'get_context_files', 'get_addable_files', 'get_updated_files', 'get_context_messages', 'run_prompt', 'clear_context'];
const missing = expected.filter((n) => !names.includes(n));
assert(missing.length === 0, `all original tools still present${missing.length ? `, missing: ${missing.join(', ')}` : ''}`);
const runPrompt = tools.tools.find((t) => t.name === 'run_prompt');
const props = runPrompt.inputSchema.properties;
assert(props.taskId?.description?.includes('task to operate on'), 'descriptions from zod v4 schemas survive JSON schema conversion');
assert(!runPrompt.inputSchema.required.includes('prompt'), 'optional params handled');
const addContextFile = tools.tools.find((t) => t.name === 'add_context_file');
assert(addContextFile.inputSchema.properties.readOnly.default === false, 'default values survive JSON schema conversion');

// 2. Call a tool end-to-end against the live API
const listRes = text(await client.callTool({ name: 'list_tasks', arguments: { limit: 3 } }));
assert(Array.isArray(listRes.tasks) && listRes.total > 0, `list_tasks live call returned ${listRes.total} tasks`);

// 3. Create a task, then read it back and clean up
const created = text(await client.callTool({ name: 'create_task', arguments: { name: 'mcp-server zod4 verify' } }));
assert(!!created.id, `create_task returned id ${created.id}`);
const got = text(await client.callTool({ name: 'get_task', arguments: { taskId: created.id } }));
assert(got.id === created.id && typeof got.messages === 'number', 'get_task round-trip works');

// 4. Argument validation through zod v4 (taskId is required)
const invalid = await client.callTool({ name: 'get_task', arguments: {} });
assert(invalid.isError === true && invalid.content[0].text.includes('taskId'), 'invalid args rejected by zod v4 schema');

await client.close();
console.log(process.exitCode ? 'VERIFICATION FAILED' : 'ALL CHECKS PASSED');
