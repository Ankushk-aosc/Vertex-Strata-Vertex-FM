import React, { useState } from 'react';
import { MessageSquare, Pin, ThumbsUp } from 'lucide-react';

export const PortalCommunity: React.FC = () => {
  const posts = [
    {
      id: 'p1',
      title: 'Scheduled Window Cleaning Next Monday',
      author: 'Sarah Jenkins (Strata Manager)',
      date: 'Yesterday at 3:15 PM',
      content: 'Abseil window cleaning will commence on the North and South facades on Monday 24 Nov from 8:00 AM. Please ensure balcony furniture is pulled back.',
      pinned: true,
    },
    {
      id: 'p2',
      title: 'Lost Parcel in Foyer Mail Room',
      author: 'Alexander Vance (Unit 101)',
      date: '20 Nov 2026',
      content: 'Has anyone seen an Australia Post package addressed to Unit 101 delivered on Wednesday? Please let me know.',
      pinned: false,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          Community Notice Wall
        </h2>
      </div>

      <div className="space-y-3">
        {posts.map((post) => (
          <div
            key={post.id}
            className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs shadow-sm"
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  {post.pinned && <Pin className="w-3.5 h-3.5 text-amber-500 fill-current" />}
                  <span>{post.title}</span>
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {post.author} • {post.date}
                </div>
              </div>
            </div>

            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{post.content}</p>
          </div>
        ))}
      </div>
    </div>
  );
};
