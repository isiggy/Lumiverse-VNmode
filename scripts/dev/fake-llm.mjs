// A stand-in for an OpenAI-compatible API that streams a fixed multi-paragraph
// reply slowly, so `e2e --stream` can watch a reply being written without a
// real model. Usage: node fake-llm.mjs PORT
import http from 'node:http';

const port = Number(process.argv[2] ?? 7870);
const REPLY = [
  '*The train rocks gently as it leaves the station, the lights of the city sliding away behind the glass.*',
  '"You know," she says, watching her reflection in the window, "I always wondered what was in that old house."',
  'She pulls the key out of the envelope and turns it over in her fingers. It is heavier than it looks, and warm, as if someone had been holding it a moment ago.',
  '"Promise me something. Whatever we find there, we look at it together."',
  '*Outside, the first glimpse of the sea appears between the hills, silver under the moon.*',
].join('\n\n');

const server = http.createServer(async (req, res) => {
  if (req.url?.endsWith('/models')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ object: 'list', data: [{ id: 'fake-storyteller', object: 'model' }] }));
    return;
  }
  if (!req.url?.endsWith('/chat/completions')) {
    res.writeHead(404).end();
    return;
  }
  let body = '';
  for await (const chunk of req) body += chunk;
  const stream = JSON.parse(body || '{}').stream !== false;
  if (!stream) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ id: 'fake', object: 'chat.completion', model: 'fake-storyteller', choices: [{ index: 0, message: { role: 'assistant', content: REPLY }, finish_reason: 'stop' }] }));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  const tokens = REPLY.match(/\s*\S+/g) ?? [];
  let closed = false;
  req.on('close', () => (closed = true));
  for (const token of tokens) {
    if (closed) return;
    res.write(`data: ${JSON.stringify({ id: 'fake', object: 'chat.completion.chunk', model: 'fake-storyteller', choices: [{ index: 0, delta: { content: token }, finish_reason: null }] })}\n\n`);
    await new Promise((resolve) => setTimeout(resolve, 90));
  }
  res.write(`data: ${JSON.stringify({ id: 'fake', object: 'chat.completion.chunk', model: 'fake-storyteller', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
  res.end('data: [DONE]\n\n');
});
server.listen(port, '127.0.0.1', () => console.log(`fake LLM on http://127.0.0.1:${port}/v1`));
