import React from 'react';

// Render the subset of Markdown used by Genie as React text and elements.
// No raw HTML, remote images, executable markup, or automatic links.
function inline(text: string): React.ReactNode[] {
  const pattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_)/g;
  const nodes: React.ReactNode[] = [];
  let offset = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    const value = match[0];
    if (index > offset) nodes.push(text.slice(offset, index));
    if (value.startsWith('`')) nodes.push(<code key={index}>{value.slice(1, -1)}</code>);
    else if (value.startsWith('**') || value.startsWith('__')) nodes.push(<strong key={index}>{value.slice(2, -2)}</strong>);
    else nodes.push(<em key={index}>{value.slice(1, -1)}</em>);
    offset = index + value.length;
  }
  if (offset < text.length) nodes.push(text.slice(offset));
  return nodes;
}

const bullet = /^\s*[-*+]\s+(.+)$/;
const ordered = /^\s*(\d+)[.)]\s+(.+)$/;
const heading = /^\s*(#{1,6})\s+(.+)$/;
const divider = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const tableRule = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;
const cells = (line: string) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim());
const isBlock = (line: string) => bullet.test(line) || ordered.test(line) || heading.test(line) || divider.test(line) || /^\s*(?:```|>)/.test(line);

export function ChatMessageContent({ content }: { content: string }) {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const start = i;
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (/^\s*```/.test(line)) {
      i++;
      const body: string[] = [];
      while (i < lines.length && !/^\s*```/.test(lines[i])) body.push(lines[i++]);
      if (i < lines.length) i++;
      blocks.push(<pre key={start}><code>{body.join('\n')}</code></pre>);
      continue;
    }
    if (divider.test(line)) { blocks.push(<hr key={start} />); i++; continue; }
    const h = line.match(heading);
    if (h) {
      const Tag = h[1].length <= 2 ? 'h3' : 'h4';
      blocks.push(<Tag key={start}>{inline(h[2].replace(/\s+#+\s*$/, ''))}</Tag>);
      i++;
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && tableRule.test(lines[i + 1])) {
      const headers = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) rows.push(cells(lines[i++]));
      blocks.push(<div key={start} className="genie-chat-table"><table><thead><tr>{headers.map((cell, j) => <th key={j} scope="col">{inline(cell)}</th>)}</tr></thead><tbody>{rows.map((row, j) => <tr key={j}>{headers.map((_, k) => <td key={k}>{inline(row[k] ?? '')}</td>)}</tr>)}</tbody></table></div>);
      continue;
    }
    if (bullet.test(line) || ordered.test(line)) {
      const isOrdered = ordered.test(line);
      const Tag = isOrdered ? 'ol' : 'ul';
      const items: React.ReactNode[] = [];
      const firstNumber = Number(line.match(ordered)?.[1] || 1);
      while (i < lines.length) {
        const item = lines[i].match(isOrdered ? ordered : bullet);
        if (!item) break;
        const key = i++;
        let body = item[isOrdered ? 2 : 1];
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !isBlock(lines[i])) body += '\n' + lines[i++].trim();
        items.push(<li key={key}>{inline(body)}</li>);
        // Support blank lines between consecutive list items.
        if (!lines[i]?.trim() && i + 1 < lines.length && (isOrdered ? ordered : bullet).test(lines[i + 1])) i++;
      }
      blocks.push(<Tag key={start} {...(isOrdered ? { start: firstNumber } : {})}>{items}</Tag>);
      continue;
    }
    if (/^\s*>/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''));
      blocks.push(<blockquote key={start}>{inline(body.join('\n'))}</blockquote>);
      continue;
    }
    const paragraph = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !isBlock(lines[i]) && !(lines[i].includes('|') && tableRule.test(lines[i + 1] || ''))) paragraph.push(lines[i++]);
    blocks.push(<p key={start}>{inline(paragraph.join('\n'))}</p>);
  }
  return <div className="genie-chat-markdown">{blocks}</div>;
}
