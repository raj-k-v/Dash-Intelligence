import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatAnswer, visibleAnswer } from './answer-format.js';

function AnswerRuns({ runs, characters }) {
  return Array.from(visibleAnswer(runs, characters), (run, index) => {
    if (run.code) return <code key={index}>{run.text}</code>;
    const content = run.italic ? <em>{run.text}</em> : run.text;
    return run.bold ? <strong key={index}>{content}</strong> : <React.Fragment key={index}>{content}</React.Fragment>;
  });
}

export function FormattedAnswer({ text }) {
  const runs = useMemo(() => formatAnswer(text), [text]);
  return <AnswerRuns runs={runs} />;
}

export function AnswerText({ text, onReveal }) {
  const runs = useMemo(() => formatAnswer(text), [text]);
  const readableText = useMemo(() => runs.map(run => run.text).join(''), [runs]);
  const length = readableText.length;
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
    <span aria-hidden="true"><AnswerRuns runs={runs} characters={visible} /></span>
    <span className="sr-only">{readableText}</span>
  </div>;
}
