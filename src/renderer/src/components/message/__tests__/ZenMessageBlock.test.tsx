import { ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GroupMessage, Message, MessageStyle, MessageViewMode, ResponseMessage, ToolMessage } from '@common/types';

import { MessageBlockWrapper } from '../MessageBlockWrapper';
import { groupZenMessages } from '../zenMessages';
import { groupAssistantMessages } from '../utils';

import { useMessageExpansionStore } from '@/stores/messageExpansionStore';

const settings = vi.hoisted(() => ({ messageStyle: undefined as string | undefined }));

vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (selector: (state: { settings: typeof settings }) => unknown) => selector({ settings }),
}));
vi.mock('@/components/common/Accordion', () => ({
  Accordion: ({
    title,
    children,
    isOpen,
    onOpenChange,
    showCollapseButton,
  }: {
    title: ReactNode;
    children: ReactNode;
    isOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    showCollapseButton?: boolean;
  }) => (
    <div>
      <div role="button" aria-expanded={!!isOpen} onClick={() => onOpenChange?.(!isOpen)}>
        {title}
      </div>
      {isOpen ? children : null}
      {isOpen && showCollapseButton && <button onClick={() => onOpenChange?.(false)}>common.close</button>}
    </div>
  ),
}));
vi.mock('@/components/extensions/ExtensionComponentWrapper', () => ({ ExtensionComponentWrapper: () => null }));
vi.mock('@/components/extensions/useExtensionMessageComponent', () => ({ useExtensionMessageComponent: () => ({ hasMatch: false }) }));
vi.mock('../AssistantMessageBlock', () => ({ AssistantMessageBlock: () => <div>Compact assistant</div> }));
vi.mock('../GroupMessageBlock', () => ({ GroupMessageBlock: ({ message }: { message: GroupMessage }) => <div>{message.group.name as string}</div> }));
vi.mock('../MessageBlock', () => ({
  MessageBlock: ({ message, remove, onFork, onRemoveUpTo }: { message: Message; remove?: () => void; onFork?: () => void; onRemoveUpTo?: () => void }) => (
    <div data-message-block data-testid={`message-${message.id}`}>
      {message.content}
      {remove && <button onClick={remove}>Remove</button>}
      {onFork && <button onClick={onFork}>Fork</button>}
      {onRemoveUpTo && <button onClick={onRemoveUpTo}>Remove up to</button>}
    </div>
  ),
}));

const response: ResponseMessage = { id: 'response', type: 'response', content: 'Visible answer', reasoning: 'Hidden reasoning', finished: true };
const tool: ToolMessage = { id: 'tool', type: 'tool', serverName: 'power', toolName: 'bash', content: JSON.stringify('Tool result'), args: {}, finished: true };
const props = { baseDir: '/project', taskId: 'task', allFiles: [], renderMarkdown: true };
const zenGroup = (children: Message[]) => groupZenMessages(children)[0];

describe('Zen messages and independent styling', () => {
  beforeEach(() => {
    settings.messageStyle = undefined;
    useMessageExpansionStore.setState({ expandedGroups: new Set() });
  });

  it('shows text immediately and expands reasoning and tools on demand', () => {
    render(<MessageBlockWrapper {...props} message={zenGroup([response, tool])} />);
    expect(screen.getByText('Visible answer')).toBeVisible();
    expect(screen.queryByText('Hidden reasoning')).not.toBeInTheDocument();
    expect(screen.queryByText(tool.content)).not.toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: /zenActivitySteps/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(tool.content)).toBeVisible();
    expect(screen.queryByText('Hidden reasoning')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'messages.zenActivityThinking' }));
    expect(screen.getByText('Hidden reasoning')).toBeVisible();

    fireEvent.click(toggle);
    expect(screen.queryByText(tool.content)).not.toBeInTheDocument();
  });

  it('places collapsed and expanded activity before the assistant response', () => {
    render(<MessageBlockWrapper {...props} message={zenGroup([response, tool])} />);
    const toggle = screen.getByRole('button', { name: /zenActivitySteps/ });
    const answer = screen.getByText('Visible answer');
    expect(toggle.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'messages.zenActivityThinking' }));
    expect(screen.getByText('Hidden reasoning').compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText(tool.content).compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps only the last assistant message visible and collapses earlier ones into activity', () => {
    const first = { ...response, id: 'response-1', content: 'First answer', reasoning: undefined } as ResponseMessage;
    const second = { ...response, id: 'response-2', content: 'Second answer', reasoning: undefined } as ResponseMessage;
    render(<MessageBlockWrapper {...props} message={zenGroup([first, tool, second])} />);

    expect(screen.getByText('Second answer')).toBeVisible();
    expect(screen.queryByText('First answer')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /zenActivitySteps/ }));
    expect(screen.getByText('First answer')).toBeVisible();

    const firstAnswer = screen.getByText('First answer');
    const toolResult = screen.getByText(tool.content);
    const secondAnswer = screen.getByText('Second answer');
    expect(firstAnswer.compareDocumentPosition(toolResult) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toolResult.compareDocumentPosition(secondAnswer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('closes the expanded activity with the close button', () => {
    render(<MessageBlockWrapper {...props} message={zenGroup([response, tool])} />);

    fireEvent.click(screen.getByRole('button', { name: /zenActivitySteps/ }));
    expect(screen.getByText(tool.content)).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    expect(screen.queryByText(tool.content)).not.toBeInTheDocument();
  });

  it('preserves expanded activity across unmounts and remembers explicit collapse', () => {
    const message = zenGroup([response, tool]);
    const first = render(<MessageBlockWrapper {...props} message={message} />);
    fireEvent.click(screen.getByRole('button', { name: /zenActivitySteps/ }));
    first.unmount();

    const second = render(<MessageBlockWrapper {...props} message={message} />);
    expect(screen.getByRole('button', { name: /zenActivitySteps/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(tool.content)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    second.unmount();

    render(<MessageBlockWrapper {...props} message={message} />);
    expect(screen.getByRole('button', { name: /zenActivitySteps/ })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(tool.content)).not.toBeInTheDocument();
  });

  it('isolates activity expansion by project, task and group when items are reused', () => {
    const message = zenGroup([response, tool]);
    const { rerender } = render(<MessageBlockWrapper {...props} message={message} />);
    fireEvent.click(screen.getByRole('button', { name: /zenActivitySteps/ }));

    rerender(<MessageBlockWrapper {...props} taskId="other-task" message={message} />);
    expect(screen.getByRole('button', { name: /zenActivitySteps/ })).toHaveAttribute('aria-expanded', 'false');

    rerender(<MessageBlockWrapper {...props} baseDir="/other-project" message={message} />);
    expect(screen.getByRole('button', { name: /zenActivitySteps/ })).toHaveAttribute('aria-expanded', 'false');

    rerender(<MessageBlockWrapper {...props} message={{ ...message, id: 'other-group' }} />);
    expect(screen.getByRole('button', { name: /zenActivitySteps/ })).toHaveAttribute('aria-expanded', 'false');

    rerender(<MessageBlockWrapper {...props} message={message} />);
    expect(screen.getByRole('button', { name: /zenActivitySteps/ })).toHaveAttribute('aria-expanded', 'true');
  });

  it('does not leak reasoning-only content into the conversation', () => {
    render(<MessageBlockWrapper {...props} message={zenGroup([{ ...response, content: '' }])} />);
    expect(screen.queryByText('Hidden reasoning')).not.toBeInTheDocument();
    expect(screen.queryByTestId('message-response')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /zenActivitySteps/ })).toBeVisible();
  });

  it('omits empty activity rows', () => {
    render(<MessageBlockWrapper {...props} message={zenGroup([{ ...response, reasoning: undefined } as ResponseMessage])} />);
    expect(screen.getByText('Visible answer')).toBeVisible();
    expect(screen.queryByRole('button', { name: /zenActivitySteps/ })).not.toBeInTheDocument();
  });

  it('updates streaming status and preserves expansion while new content arrives', () => {
    const { rerender } = render(
      <MessageBlockWrapper {...props} message={zenGroup([{ ...response, finished: false } as ResponseMessage, { ...tool, content: '' }])} inProgress />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('messages.zenRunningTool');
    fireEvent.click(screen.getByRole('button', { name: /zenActivity/ }));
    rerender(<MessageBlockWrapper {...props} message={zenGroup([response, tool])} />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText(tool.content)).toBeVisible();
  });

  it('keeps failed tools inside activity until expanded', () => {
    const failed = { ...tool, content: '{"exitCode":1,"stderr":"Failure"}' };
    render(<MessageBlockWrapper {...props} message={zenGroup([response, failed])} />);
    expect(screen.queryByText(failed.content)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /zenActivitySteps/ }));
    expect(screen.getByText(failed.content)).toBeVisible();
    expect(screen.queryByText('Hidden reasoning')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /zenActivitySteps/ }));
    expect(screen.queryByText(failed.content)).not.toBeInTheDocument();
  });

  it('forwards actions to original message IDs, and disables removal during generation', () => {
    const removeMessage = vi.fn();
    const onForkFromMessage = vi.fn();
    const onRemoveUpToMessage = vi.fn();
    const message = zenGroup([{ ...response, reasoning: undefined } as ResponseMessage]);
    const { rerender } = render(
      <MessageBlockWrapper
        {...props}
        message={message}
        removeMessage={removeMessage}
        onForkFromMessage={onForkFromMessage}
        onRemoveUpToMessage={onRemoveUpToMessage}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fork' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove up to' }));
    expect(removeMessage).toHaveBeenCalledWith(expect.objectContaining({ id: response.id }));
    expect(onForkFromMessage).toHaveBeenCalledWith(expect.objectContaining({ id: response.id }));
    expect(onRemoveUpToMessage).toHaveBeenCalledWith(expect.objectContaining({ id: response.id }));
    rerender(<MessageBlockWrapper {...props} message={message} removeMessage={removeMessage} inProgress />);
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
  });

  it('defaults to the existing full style', () => {
    const { container } = render(<MessageBlockWrapper {...props} message={response} />);
    expect(container.firstElementChild).toHaveAttribute('data-message-style', MessageStyle.Full);
  });

  it.each(Object.values(MessageViewMode).flatMap((view) => Object.values(MessageStyle).map((style) => ({ view, style }))))(
    'supports $view view with $style style',
    ({ view, style }) => {
      settings.messageStyle = style;
      const messages = [response, tool];
      const processed =
        view === MessageViewMode.Zen ? groupZenMessages(messages) : view === MessageViewMode.Compact ? groupAssistantMessages(messages) : messages;
      const { container } = render(<MessageBlockWrapper {...props} message={processed[0]} />);
      expect(container.firstElementChild).toHaveAttribute('data-message-style', style);
    },
  );
});
