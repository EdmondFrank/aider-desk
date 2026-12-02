import { forwardRef, ReactNode, useImperativeHandle, useRef } from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GroupMessage, Message, MessageViewMode, ResponseMessage, ToolMessage } from '@common/types';

import { Messages } from '../Messages';
import { VirtualizedMessages } from '../VirtualizedMessages';
import { GroupMessageBlock } from '../GroupMessageBlock';

const settings = vi.hoisted(() => ({ messageViewMode: 'full', showMessageMap: false }));
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (selector: (state: { settings: typeof settings }) => unknown) => selector({ settings }),
}));
vi.mock('../MessageBlockWrapper', () => ({
  MessageBlockWrapper: ({ message }: { message: Message }) => <div data-testid="rendered-message" data-message-type={message.type} />,
}));
vi.mock('../MessageBlock', () => ({ MessageBlock: () => null }));
vi.mock('../MessageBar', () => ({ MessageBar: () => null }));
vi.mock('@/components/common/Accordion', () => ({ Accordion: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/hooks/useUserMessageNavigation', () => ({
  useUserMessageNavigation: () => ({ hasPreviousUserMessage: false, hasNextUserMessage: false }),
}));
vi.mock('@/hooks/useScrollingPaused', () => ({
  useScrollingPaused: () => ({ scrollingPaused: true, eventHandlers: {} }),
}));
vi.mock('@legendapp/list/react', () => ({
  LegendList: forwardRef(function LegendList(
    { data, renderItem }: { data: Message[]; renderItem: (props: { item: Message; index: number }) => ReactNode },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    useImperativeHandle(ref, () => ({ getScrollableNode: () => containerRef.current, getState: () => ({ start: 0, end: 0 }) }), []);
    return (
      <div ref={containerRef}>
        {data.map((item, index) => (
          <div key={item.id}>{renderItem({ item, index })}</div>
        ))}
      </div>
    );
  }),
}));

const response: ResponseMessage = { id: 'response', type: 'response', content: 'Answer', finished: true };
const tool: ToolMessage = { id: 'tool', type: 'tool', serverName: 'power', toolName: 'bash', content: '{}', args: {}, finished: true };
const messages: Message[] = [{ id: 'user', type: 'user', content: 'Question' }, response, tool, { ...response, id: 'last' }];
const props = { baseDir: '/project', taskId: 'task', allFiles: [], renderMarkdown: true };
const renderedTypes = () => screen.getAllByTestId('rendered-message').map((element) => element.getAttribute('data-message-type'));

describe('Message view mode integration', () => {
  beforeEach(() => {
    settings.messageViewMode = MessageViewMode.Full;
  });

  it.each([
    { name: 'regular', Component: Messages },
    { name: 'virtualized', Component: VirtualizedMessages },
  ])('switches $name lists between full, compact and Zen without changing history', ({ Component }) => {
    const { rerender } = render(<Component {...props} messages={messages} inProgress={false} />);
    expect(renderedTypes()).toEqual(['user', 'response', 'tool', 'response']);
    settings.messageViewMode = MessageViewMode.Compact;
    rerender(<Component {...props} messages={[...messages]} inProgress={false} />);
    expect(renderedTypes()).toEqual(['user', 'assistant-group', 'response']);
    settings.messageViewMode = MessageViewMode.Zen;
    rerender(<Component {...props} messages={[...messages]} inProgress={false} />);
    expect(renderedTypes()).toEqual(['user', 'zen-group']);
    settings.messageViewMode = MessageViewMode.Full;
    rerender(<Component {...props} messages={[...messages]} inProgress={false} />);
    expect(renderedTypes()).toEqual(['user', 'response', 'tool', 'response']);
    expect(messages).toHaveLength(4);
  });

  it('uses the selected mode for nested groups', () => {
    const message: GroupMessage = { id: 'group', type: 'group', content: '', children: messages, group: { id: 'group', finished: true } };
    const { rerender } = render(<GroupMessageBlock {...props} message={message} />);
    expect(renderedTypes()).toEqual(['user', 'response', 'tool', 'response']);
    settings.messageViewMode = MessageViewMode.Zen;
    rerender(<GroupMessageBlock {...props} message={message} renderMarkdown={false} />);
    expect(renderedTypes()).toEqual(['user', 'zen-group']);
    settings.messageViewMode = MessageViewMode.Compact;
    rerender(<GroupMessageBlock {...props} message={{ ...message, children: [...messages] }} />);
    expect(renderedTypes()).toEqual(['user', 'assistant-group', 'response']);
  });
});
