// Only separate citation presentation. Never hide warnings or alter the model's substantive answer.
(function (root) {
  function splitAgentReply(value) {
    let body = String(value ?? '').replace(/\r\n?/g, '\n');
    const sources = [];
    function add(value) {
      String(value).split('\n').forEach(line => {
        const cleaned = line.replace(/^\s*(?:[-*•]\s+|\d+[.)、]\s*)/, '').trim();
        if (/^https?:\/\/\S+$/.test(cleaned) && sources.length && !/https?:\/\//.test(sources[sources.length - 1])) {
          sources[sources.length - 1] += ' · ' + cleaned;
        } else if (cleaned && !sources.includes(cleaned)) sources.push(cleaned);
      });
    }
    // Legacy inline 【出处：…】 / 【依据：…】, including Markdown wrappers.
    body = body.replace(/(?:\*\*)?【(?:出处|来源|依据)\s*[:：]\s*([^】]+)】(?:\*\*)?/g, (_, source) => { add(source); return ''; });
    // Canonical separate footer, with optional heading/Markdown decoration.
    const marker = /(?:^|\n)[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*)?(?:【(?:出处|来源|依据)】|(?:出处|来源|依据)[:：])(?:\*\*)?[ \t]*/g;
    const found = [...body.matchAll(marker)];
    if (found.length) {
      const last = found[found.length - 1];
      add(body.slice(last.index + last[0].length));
      body = body.slice(0, last.index);
    }
    body = body.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return { body, sources };
  }
  root.splitAgentReply = splitAgentReply;
})(typeof window !== 'undefined' ? window : globalThis);
