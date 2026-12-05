import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('main chat memory retrieval wiring', () => {
  it('keeps private archive lookups out of public web search in every final request path', () => {
    const chatSource = readFileSync(new URL('../pages/Chat.tsx', import.meta.url), 'utf8');

    expect(chatSource).toMatch(/const privateMemoryLookup = isPrivateMemoryLookup\(currentQuery\)/);
    expect(chatSource).toMatch(/const usePublicWebSearch = webSearch && !privateMemoryLookup/);
    expect(chatSource.match(/webSearch: usePublicWebSearch/g)).toHaveLength(3);
  });

  it('wires people recall, person tags and one-round [搜索:] into every request path', () => {
    const chatSource = readFileSync(new URL('../pages/Chat.tsx', import.meta.url), 'utf8');

    // 0.8.0：固定标记规则进稳定 system，召回/日记进每轮尾巴（仍然每轮都发）
    expect(chatSource).toContain('staticPrompts.push(MEMORY_TAG_PROMPT, PERSON_TAG_PROMPT, SEARCH_TAG_PROMPT, DIARY_TAG_PROMPT)');
    expect(chatSource).toContain('if (peopleText) prompt.people = peopleText');
    expect(chatSource).toContain('if (memoryContext.text) prompt.memory = memoryContext.text');
    expect(chatSource).toContain('if (crossRecallText) prompt.crossRecall = crossRecallText');
    expect(chatSource).toContain('if (archiveContext.prompt) prompt.archive = archiveContext.prompt');
    expect(chatSource.match(/await takeTools\(/g)).toHaveLength(3);
    expect(chatSource).toContain('(await takeSearch(raw)) || (await takeAlbum(raw))');
    // 工具第二轮结果并进尾巴，三条请求路径都有
    expect(chatSource.match(/turnTail = joinPromptParts\(\[turnTail, searchExtra\]\)/g)).toHaveLength(3);
    expect(chatSource).toContain('if (diaryBlock.text) prompt.diary = diaryBlock.text');
    // system 不再被逐轮追加；每条最终请求都带尾巴
    expect(chatSource).not.toMatch(/\bsystem \+=/);
    expect(chatSource).toContain('const outgoing = () => appendTurnTail(apiMsgs, turnTail)');
    expect(chatSource).not.toMatch(/\(channel!?, apiMsgs, system/);
    expect(chatSource).not.toMatch(/messages: apiMsgs,/);
    expect(chatSource).toContain('useMemoryStore.getState().markUsed(usedMemoryIds)');
  });
});
