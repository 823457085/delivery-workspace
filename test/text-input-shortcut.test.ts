import test from 'node:test';
import assert from 'node:assert/strict';
import { handleTextInputShortcut } from '../src/shared/ui/text-input-shortcut';

function press(key: string, isComposing = false, keyCode = 0) {
  const event = Object.assign(new Event('keydown', { bubbles: true, cancelable: true }), {
    key, isComposing, keyCode,
  }) as KeyboardEvent;
  const actions: string[] = [];
  handleTextInputShortcut(event, () => actions.push('enter'), () => actions.push('escape'));
  return { actions, prevented: event.defaultPrevented };
}

test('输入法确认和取消候选时保留浏览器默认处理，包括 keyCode 229 的组合事件', () => {
  for (const key of ['Enter', 'Escape']) {
    assert.deepEqual(press(key, true), { actions: [], prevented: false });
    assert.deepEqual(press(key, false, 229), { actions: [], prevented: false });
  }
});

test('普通按键能输入，结束组字后回车与 Escape 各执行一次对应操作', () => {
  assert.deepEqual(press('a'), { actions: [], prevented: false });
  assert.deepEqual(press('Enter'), { actions: ['enter'], prevented: true });
  assert.deepEqual(press('Escape'), { actions: ['escape'], prevented: true });
});
