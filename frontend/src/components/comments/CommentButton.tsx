import React, { useState } from 'react';
import { Badge, Button } from 'antd';
import { MessageOutlined } from '@ant-design/icons';
import { useGetCommentCountQuery } from '../../store/api/socialApi';
import CommentsPanel from './CommentsPanel';

interface CommentButtonProps {
  noteId: number;
  canComment?: boolean;
  authorName?: string | null;
}

/** 编辑器顶栏评论入口：带未读/总数角标，点击打开评论抽屉 */
export default function CommentButton({ noteId, canComment = true, authorName }: CommentButtonProps) {
  const [open, setOpen] = useState(false);
  const { data: count = 0 } = useGetCommentCountQuery(noteId, { skip: !noteId });

  return (
    <>
      <Badge count={count} size="small" offset={[-4, 4]}>
        <Button
          type="text"
          icon={<MessageOutlined style={{ fontSize: 16 }} />}
          onClick={() => setOpen(true)}
          disabled={!noteId}
        />
      </Badge>
      <CommentsPanel
        noteId={noteId}
        open={open}
        onClose={() => setOpen(false)}
        canComment={canComment}
        authorName={authorName}
      />
    </>
  );
}
