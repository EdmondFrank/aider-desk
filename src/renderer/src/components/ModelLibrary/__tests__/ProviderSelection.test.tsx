import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AvailableExtension } from '@common/types';

import { ProviderSelection } from '../ProviderSelection';

import { useOfficialProviderExtensions } from '@/hooks/useOfficialProviderExtensions';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => (key.startsWith('providers.') ? key.slice('providers.'.length) : key),
  }),
}));

vi.mock('@/hooks/useOfficialProviderExtensions', () => ({
  useOfficialProviderExtensions: vi.fn(),
}));

const mockInstallExtension = vi.fn();

const mockProviderExtension = {
  id: 'ollama-extra',
  name: 'ollama extra',
  version: '1.4.0',
  type: 'folder',
  repositoryUrl: 'https://github.com/magiksoft/aider-desk/tree/main/packages/extensions/extensions/',
  iconUrl: 'https://example.com/icon.png',
  capabilities: ['providers'],
} as unknown as AvailableExtension;

describe('ProviderSelection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useOfficialProviderExtensions).mockReturnValue({
      providerExtensions: [mockProviderExtension],
      installingExtensionIds: new Set<string>(),
      installExtension: mockInstallExtension,
    });
  });

  it('shows all providers by default when collapsedProviders is not provided', () => {
    render(<ProviderSelection onSelectProvider={vi.fn()} />);

    expect(screen.getByText('openai')).toBeInTheDocument();
    expect(screen.getByText('morse')).toBeInTheDocument();
    expect(screen.queryByText('onboarding.providers.showAll')).not.toBeInTheDocument();
  });

  it('shows only collapsed providers initially with a show all button', () => {
    render(<ProviderSelection onSelectProvider={vi.fn()} collapsedProviders={['openai', 'anthropic', 'gemini']} />);

    expect(screen.getByText('openai')).toBeInTheDocument();
    expect(screen.getByText('anthropic')).toBeInTheDocument();
    expect(screen.getByText('gemini')).toBeInTheDocument();
    expect(screen.queryByText('morse')).not.toBeInTheDocument();
    expect(screen.getByText('onboarding.providers.showAll')).toBeInTheDocument();
  });

  it('preserves the given collapsed provider order', () => {
    const { container } = render(<ProviderSelection onSelectProvider={vi.fn()} collapsedProviders={['openai', 'anthropic', 'gemini']} />);

    const names = Array.from(container.querySelectorAll('span.text-sm')).map((el) => el.textContent);
    expect(names).toEqual(['openai', 'anthropic', 'gemini']);
  });

  it('hides extension provider cards while collapsed', () => {
    render(<ProviderSelection onSelectProvider={vi.fn()} collapsedProviders={['openai']} />);

    expect(screen.queryByText('ollama extra')).not.toBeInTheDocument();
  });

  it('expands to all providers when show all is clicked', () => {
    render(<ProviderSelection onSelectProvider={vi.fn()} collapsedProviders={['openai']} />);

    fireEvent.click(screen.getByText('onboarding.providers.showAll'));

    expect(screen.getByText('morse')).toBeInTheDocument();
    expect(screen.queryByText('onboarding.providers.showAll')).not.toBeInTheDocument();
  });

  it('renders official extension provider cards in the expanded list', () => {
    render(<ProviderSelection onSelectProvider={vi.fn()} collapsedProviders={['openai']} />);

    fireEvent.click(screen.getByText('onboarding.providers.showAll'));

    expect(screen.getByText('ollama extra')).toBeInTheDocument();
  });

  it('sorts extension cards into the native list by name', () => {
    render(<ProviderSelection onSelectProvider={vi.fn()} />);

    const extensionCard = screen.getByText('ollama extra');
    const ollamaCard = screen.getByText('ollama');
    const openaiCard = screen.getByText('openai');

    expect(ollamaCard.compareDocumentPosition(extensionCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(extensionCard.compareDocumentPosition(openaiCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows an extension chip on extension cards', () => {
    render(<ProviderSelection onSelectProvider={vi.fn()} />);

    expect(screen.getByText('onboarding.providers.extensionChip')).toBeInTheDocument();
  });

  it('shows installing state on an extension card while installing', () => {
    vi.mocked(useOfficialProviderExtensions).mockReturnValue({
      providerExtensions: [mockProviderExtension],
      installingExtensionIds: new Set<string>(['ollama-extra']),
      installExtension: mockInstallExtension,
    });

    render(<ProviderSelection onSelectProvider={vi.fn()} />);

    expect(screen.getByText('onboarding.providers.installingExtension')).toBeInTheDocument();
    expect(screen.queryByText('ollama extra')).not.toBeInTheDocument();
  });

  it('installs an extension when its card is clicked', () => {
    render(<ProviderSelection onSelectProvider={vi.fn()} />);

    fireEvent.click(screen.getByText('ollama extra'));

    expect(mockInstallExtension).toHaveBeenCalledWith(mockProviderExtension);
  });
});
