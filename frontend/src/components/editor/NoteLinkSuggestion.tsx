import React from 'react';
import { FileTextOutlined, TableOutlined, SearchOutlined } from '@ant-design/icons';
import './NoteLinkSuggestion.css';

export interface NoteLinkCandidate {
  id: number;
  title: string;
  noteType: string;
}

export interface NoteLinkSuggestionProps {
  /** 视口坐标（光标处） */
  coords: { left: number; top: number; bottom?: number };
  query: string;
  candidates: NoteLinkCandidate[];
  activeIndex: number;
  searching?: boolean;
  onPick: (note: NoteLinkCandidate) => void;
  onHover: (index: number) => void;
  onDismiss: () => void;
}

/** `[[` 触发的笔记候选下拉（fixed 定位，跟随光标） */
const NoteLinkSuggestion: React.FC<NoteLinkSuggestionProps> = ({
  coords,
  query,
  candidates,
  activeIndex,
  searching,
  onPick,
  onHover,
  onDismiss,
}) => {
  const top = Math.min(coords.bottom ?? coords.top + 20, window.innerHeight - 240);
  const left = Math.min(coords.left, window.innerWidth - 300);
  return (
    <div className="note-link-suggest" style={{ top: top + 4, left }} role="listbox" aria-label="note-link-suggestion">
      <div className="note-link-suggest-header">
        <SearchOutlined />
        <span>链接到笔记</span>
        {query && <code className="note-link-suggest-query">{query}</code>}
        <button type="button" className="note-link-suggest-close" aria-label="close" onClick={onDismiss}>
          esc
        </button>
      </div>
      {candidates.map((note, idx) => (
        <div
          key={note.id}
          role="option"
          aria-selected={idx === activeIndex}
          className={`note-link-suggest-item${idx === activeIndex ? ' active' : ''}`}
          onMouseEnter={() => onHover(idx)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(note)}
        >
          <span className="note-link-suggest-icon">
            {note.noteType === 'spreadsheet' ? <TableOutlined /> : <FileTextOutlined />}
          </span>
          <span className="note-link-suggest-title">{note.title}</span>
        </div>
      ))}
      {candidates.length === 0 && (
        <div className="note-link-suggest-empty">
          {searching ? '…' : '没有匹配的笔记，继续输入标题，或 esc 保留纯文本'}
        </div>
      )}
    </div>
  );
};

export default NoteLinkSuggestion;
