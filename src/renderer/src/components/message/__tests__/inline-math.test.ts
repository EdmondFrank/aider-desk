import { describe, expect, it } from 'vitest';

import { upgradeInlineMath } from '../inline-math';

describe('upgradeInlineMath', () => {
  it('upgrades single-dollar spans that contain LaTeX commands', () => {
    expect(upgradeInlineMath('The formula $E = mc^2$ is famous.')).toBe('The formula $$E = mc^2$$ is famous.');
    expect(upgradeInlineMath('$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$ works')).toBe('$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$ works');
  });

  it('keeps currency amounts and prose with multiple dollars literal', () => {
    const text = 'Bonuses ($500 at $1k first invoice, $3,500 at $10k/mo) and **$25,000/month total**, earn **$0** vs $1,000/month.';
    expect(upgradeInlineMath(text)).toBe(text);
    expect(upgradeInlineMath('The price is \\$5.00, not \\$10.00.')).toBe('The price is \\$5.00, not \\$10.00.');
  });

  it('leaves spans without leading or trailing whitespace inside delimiters untouched otherwise', () => {
    expect(upgradeInlineMath('$ just a price $5')).toBe('$ just a price $5');
    expect(upgradeInlineMath('$')).toBe('$');
  });

  it('skips inline code spans and fenced code blocks', () => {
    expect(upgradeInlineMath('Use `$x^2$` literally.')).toBe('Use `$x^2$` literally.');
    expect(upgradeInlineMath('Before\n\n```latex\n$x^2$\n```\n\nAfter')).toBe('Before\n\n```latex\n$x^2$\n```\n\nAfter');
    expect(upgradeInlineMath('~~~\n$x^2$\n~~~')).toBe('~~~\n$x^2$\n~~~');
  });

  it('keeps existing display math intact', () => {
    expect(upgradeInlineMath('$$\n\\frac{a}{b}\n$$')).toBe('$$\n\\frac{a}{b}\n$$');
    expect(upgradeInlineMath('Inline $$x^2$$ formula')).toBe('Inline $$x^2$$ formula');
  });

  it('does not pair a closing dollar with a following display delimiter', () => {
    expect(upgradeInlineMath('price $5 and $$x^2$$')).toBe('price $5 and $$x^2$$');
  });
});
