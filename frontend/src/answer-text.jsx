import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatAnswerBlocks, visibleAnswer } from './answer-format.js';
import './answer-table.css';

function AnswerRuns({ runs, characters }) {
  return Array.from(visibleAnswer(runs, characters), (run, index) => {
    if (run.code) return <code key={index}>{run.text}</code>;
    const content = run.italic ? <em>{run.text}</em> : run.text;
    return run.bold ? <strong key={index}>{content}</strong> : <React.Fragment key={index}>{content}</React.Fragment>;
  });
}

function AnswerTable({ header, rows, alignments }) {
  return <div className="answer-table-scroll" role="region" aria-label="Answer table" tabIndex={0}>
    <table className="answer-table">
      <thead>
        <tr>{header.map((runs, index) => <th key={index} scope="col" data-align={alignments[index]}>
          <AnswerRuns runs={runs} />
        </th>)}</tr>
      </thead>
      <tbody>
        {rows.map((row, index) => <tr key={index}>
          {row.map((runs, column) => <td key={column} data-align={alignments[column]}>
            <AnswerRuns runs={runs} />
          </td>)}
        </tr>)}
      </tbody>
    </table>
  </div>;
}

function AnswerBlocks({ blocks, characters = Infinity }) {
  let remaining = characters;
  return blocks.map((block, index) => {
    const visible = remaining;
    remaining -= block.length;
    if (block.type === 'table') return visible > 0 ? <AnswerTable key={index} {...block} /> : null;
    return <React.Fragment key={index}>
      {characters === Infinity ? <AnswerRuns runs={block.runs} /> : <>
        <span aria-hidden="true"><AnswerRuns runs={block.runs} characters={visible} /></span>
        <span className="sr-only">{block.readable}</span>
      </>}
    </React.Fragment>;
  });
}

export function FormattedAnswer({ text }) {
  const blocks = useMemo(() => formatAnswerBlocks(text), [text]);
  return <div className="message-text"><AnswerBlocks blocks={blocks} /></div>;
}

export function AnswerText({ text, onReveal }) {
  const blocks = useMemo(() => formatAnswerBlocks(text), [text]);
  const length = blocks.reduce((total, block) => total + block.length, 0);
  const [visible, setVisible] = useState(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? length : 0);
  const onRevealRef = useRef(onReveal);
  onRevealRef.current = onReveal;

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setVisible(length);
      return;
    }
    let frame;
    let start;
    const tick = timestamp => {
      if (start === undefined) start = timestamp;
      const count = Math.min(length, Math.floor((timestamp - start) * 0.09) + 1);
      setVisible(count);
      onRevealRef.current();
      if (count < length) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [text, length]);

  return <div className="message-text">
    <AnswerBlocks blocks={blocks} characters={visible} />
  </div>;
}
