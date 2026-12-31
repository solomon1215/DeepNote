import React from 'react';
import { FileTextOutlined, EditOutlined, FireOutlined, CalendarOutlined } from '@ant-design/icons';
import { Spin } from 'antd';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';
import { useGetWritingStatsQuery } from '../store/api/statsApi';
import { useNavigate } from 'react-router-dom';
import './WritingStatsPage.css';

const fmt = (n: number): string => {
  if (i18n.language === 'en') return n >= 1000 ? `${(n / 1000).toFixed(1)}K` : n.toLocaleString('en-US');
  if (n >= 10000) return `${(n / 10000).toFixed(1)} 万`;
  return n.toLocaleString();
};

const CHART_BLUE = '#1e3a5f';

/** 每日写作字数趋势：面积折线图（纯 SVG） */
const TrendChart: React.FC<{ data: { date: string; chars: number }[] }> = ({ data }) => {
  const { t } = useTranslation();
  const W = 700, H = 190, PAD_L = 40, PAD_B = 26, PAD_T = 14;
  const innerW = W - PAD_L - 10, innerH = H - PAD_B - PAD_T;
  const max = Math.max(...data.map((d) => d.chars), 1);
  const step = innerW / Math.max(data.length - 1, 1);
  const y = (v: number) => PAD_T + innerH - (v / max) * innerH;
  const pts = data.map((d, i) => [PAD_L + i * step, y(d.chars)] as const);
  const line = pts.map(([x, py], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${py.toFixed(1)}`).join(' ');
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${(PAD_T + innerH).toFixed(1)} L${PAD_L},${(PAD_T + innerH).toFixed(1)} Z`;

  // 峰值标注
  const peakIdx = data.reduce((best, d, i) => (d.chars > data[best].chars ? i : best), 0);
  const peak = pts[peakIdx];

  // Y 轴刻度
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((r) => ({ v: Math.round(max * r), y: y(max * r) }));
  // X 轴起止日期
  const x0 = data[0]?.date.slice(5) ?? '';
  const xN = data[data.length - 1]?.date.slice(5) ?? '';

  return (
    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} className="trend-svg">
      {ticks.map((tk, i) => (
        <g key={i}>
          {i > 0 && <line x1={PAD_L} y1={tk.y} x2={W - 10} y2={tk.y} stroke="#edf0f3" />}
          <text x={PAD_L - 6} y={tk.y + 4} fontSize="11" fill="#a0aec0" textAnchor="end">{tk.v}</text>
        </g>
      ))}
      <path d={area} fill="rgba(30,58,95,0.10)" />
      <path d={line} fill="none" stroke={CHART_BLUE} strokeWidth="2" />
      <circle cx={peak[0]} cy={peak[1]} r="4" fill={CHART_BLUE} />
      <rect x={Math.min(Math.max(peak[0] - 40, PAD_L), W - 92)} y={Math.max(peak[1] - 24, 2)} rx="4" width="80" height="20" fill={CHART_BLUE} />
      <text x={Math.min(Math.max(peak[0], PAD_L + 40), W - 52)} y={Math.max(peak[1] - 10, 16)} fontSize="11" fill="#fff" textAnchor="middle">
        {t('stats.peak', { n: fmt(data[peakIdx].chars) })}
      </text>
      <text x={PAD_L} y={H - 8} fontSize="11" fill="#a0aec0">{x0}</text>
      <text x={W - 20} y={H - 8} fontSize="11" fill="#a0aec0" textAnchor="end">{xN}</text>
    </svg>
  );
};

/** 写作热力图：近 12 周按天着色（纯 SVG） */
const Heatmap: React.FC<{ data: { date: string; chars: number }[] }> = ({ data }) => {
  const { t } = useTranslation();
  const max = Math.max(...data.map((d) => d.chars), 1);
  const level = (v: number): number => {
    if (v <= 0) return 0;
    const r = v / max;
    if (r <= 0.25) return 1;
    if (r <= 0.5) return 2;
    if (r <= 0.75) return 3;
    return 4;
  };
  const CELL = 13, GAP = 4;
  // 按周分组：第一天对齐到周一
  const weeks: { date: string; chars: number }[][] = [];
  data.forEach((d) => {
    const dow = (new Date(d.date).getDay() + 6) % 7; // 周一=0
    if (dow === 0 || weeks.length === 0) weeks.push([]);
    weeks[weeks.length - 1].push(d);
  });
  const colors = ['#edf0f3', '#c9d7e8', '#8fb0d4', '#4a7bb0', '#1e3a5f'];
  return (
    <div className="heatmap-wrap">
      <svg width="100%" height={weeks.length * (CELL + GAP)} viewBox={`0 0 ${weeks.length * (CELL + GAP)} ${7 * (CELL + GAP)}`}>
        {weeks.map((wk, wi) =>
          wk.map((d, di) => (
            <rect key={d.date} x={wi * (CELL + GAP)} y={di * (CELL + GAP)} width={CELL} height={CELL} rx="3"
              fill={colors[level(d.chars)]}>
              <title>{t('stats.heatTitle', { date: d.date, chars: d.chars.toLocaleString() })}</title>
            </rect>
          ))
        )}
      </svg>
      <div className="heatmap-legend">
        <span>{t('stats.legendLess')}</span>
        {colors.map((c) => <i key={c} style={{ background: c }} />)}
        <span>{t('stats.legendMore')}</span>
      </div>
    </div>
  );
};

const WritingStatsPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data, isLoading } = useGetWritingStatsQuery();

  if (isLoading || !data) {
    return <div className="stats-loading"><Spin size="large" /></div>;
  }

  const { overview, dailyTrend, heatmap, tags, topNotes } = data;
  const maxTag = Math.max(...tags.map((tg) => tg.noteCount), 1);
  const activeDays = heatmap.filter((d) => d.chars > 0).length;
  const avgChars = Math.round(dailyTrend.reduce((s, d) => s + d.chars, 0) / Math.max(dailyTrend.length, 1));

  return (
    <div className="writing-stats">
      <div className="stats-head">
        <div>
          <h2 className="stats-title">{t('stats.title')}</h2>
          <p className="stats-sub">{t('stats.subtitle')}</p>
        </div>
      </div>

      {/* 概览卡片 */}
      <div className="stat-cards">
        <div className="stat-card">
          <div className="stat-label"><FileTextOutlined className="sc-ico" />{t('stats.noteCount')}</div>
          <div className="stat-value">{overview.noteCount}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label"><EditOutlined className="sc-ico" />{t('stats.totalChars')}</div>
          <div className="stat-value">{fmt(overview.totalChars)}</div>
          <div className="stat-delta">{t('stats.avgDaily', { n: avgChars.toLocaleString() })}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label"><FireOutlined className="sc-ico" />{t('stats.currentStreak')}</div>
          <div className="stat-value">{overview.currentStreak}<small> {t('stats.days')}</small></div>
          <div className="stat-delta gray">{t('stats.longest', { n: overview.longestStreak })}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label"><CalendarOutlined className="sc-ico" />{t('stats.monthNew')}</div>
          <div className="stat-value">{overview.monthNewNotes}<small> {t('stats.notesUnit')}</small></div>
          <div className="stat-delta gray">{t('stats.activeDays', { n: activeDays })}</div>
        </div>
      </div>

      {/* 行 1：趋势 + 热力图 */}
      <div className="stats-row row-1">
        <div className="stats-panel">
          <div className="panel-head">
            <h3>{t('stats.dailyTrend')}</h3>
            <span className="panel-tip">{t('stats.trendTip')}</span>
          </div>
          <TrendChart data={dailyTrend} />
          <div className="chart-note">{t('stats.charsNote')}</div>
        </div>
        <div className="stats-panel">
          <div className="panel-head">
            <h3>{t('stats.heatmap')}</h3>
            <span className="panel-tip">{t('stats.heatmapTip')}</span>
          </div>
          <Heatmap data={heatmap} />
        </div>
      </div>

      {/* 行 2：标签分布 + 高产笔记 */}
      <div className="stats-row row-2">
        <div className="stats-panel">
          <div className="panel-head">
            <h3>{t('stats.tagDist')}</h3>
            <span className="panel-tip">{t('stats.tagTip')}</span>
          </div>
          {tags.length === 0 ? (
            <div className="empty-hint">{t('stats.noTags')}</div>
          ) : (
            <div className="bar-list">
              {tags.map((tg) => (
                <div className="bl-row" key={tg.name}>
                  <div className="bl-name" title={tg.name}>{tg.name}</div>
                  <div className="bl-track">
                    <div className="bl-fill" style={{ width: `${(tg.noteCount / maxTag) * 100}%` }} />
                  </div>
                  <div className="bl-val">{tg.noteCount}</div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="stats-panel">
          <div className="panel-head">
            <h3>{t('stats.topNotes')}</h3>
            <span className="panel-tip">{t('stats.topTip')}</span>
          </div>
          {topNotes.length === 0 ? (
            <div className="empty-hint">{t('stats.noNotes')}</div>
          ) : (
            <div className="top-list">
              {topNotes.map((nt, i) => (
                <div className="tl-row" key={nt.id} onClick={() => navigate(`/editor/${nt.id}`)}>
                  <div className="tl-rank">{i + 1}</div>
                  <div className="tl-name" title={nt.title}>{nt.title || t('stats.untitled')}</div>
                  <div className="tl-meta">{nt.chars.toLocaleString()} · {nt.updatedAt.slice(5, 10)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default WritingStatsPage;
