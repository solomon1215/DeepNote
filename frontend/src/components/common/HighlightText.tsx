import React from 'react';
import './HighlightText.css';

interface HighlightTextProps {
  text: string;
  keyword: string;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 按空格/标点拆分关键词，对命中的片段做 <mark> 高亮（纯 React 节点渲染，无 XSS 风险） */
const HighlightText: React.FC<HighlightTextProps> = ({ text, keyword }) => {
  if (!text) return null;
  const terms = Array.from(
    new Set(keyword.trim().split(/[^\p{L}\p{N}]+/u).filter(Boolean))
  ).sort((a, b) => b.length - a.length);

  if (terms.length === 0) return <>{text}</>;

  const lowerTerms = new Set(terms.map((t) => t.toLowerCase()));
  const regex = new RegExp(`(${terms.map(escapeRegExp).join('|')})`, 'gi');

  return (
    <>
      {text.split(regex).map((part, i) =>
        part && lowerTerms.has(part.toLowerCase()) ? (
          <mark key={i} className="search-highlight">{part}</mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  );
};

export default HighlightText;
