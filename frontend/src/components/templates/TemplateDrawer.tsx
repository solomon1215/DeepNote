import React, { useState, useRef, useEffect } from 'react';
import { Modal, Spin, message } from 'antd';
import { DeleteOutlined, EditOutlined, EllipsisOutlined, PlusOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useGetTemplatesQuery, useUseTemplateMutation, useDeleteTemplateMutation } from '../../store/api/templatesApi';
import type { Template } from '../../store/api/templatesApi';
import './TemplateDrawer.css';

interface TemplateDrawerProps {
  open: boolean;
  onClose: () => void;
}

const TemplateDrawer: React.FC<TemplateDrawerProps> = ({ open, onClose }) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language?.startsWith('en') ? 'en' : 'zh';
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'recommend' | 'my'>('recommend');
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({
    [t('template.team')]: true,
    [t('template.personal')]: false,
    [t('template.basic')]: true,
  });
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const [selectedMyTemplate, setSelectedMyTemplate] = useState<Template | null>(null);
  const [dropdownOpenId, setDropdownOpenId] = useState<number | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const prevOpenRef = useRef(false);

  const { data: templates = [], isLoading, refetch } = useGetTemplatesQuery(lang, { skip: !open, refetchOnMountOrArgChange: true });
  const [useTemplate, { isLoading: usingTemplate }] = useUseTemplateMutation();
  const [deleteTemplate] = useDeleteTemplateMutation();

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setActiveTab('recommend');
      setSelectedMyTemplate(null);
    }
    prevOpenRef.current = open;
  }, [open]);

  // 模板列表异步到达时自动选中首项，避免打开弹窗后直接点「使用此模板」无响应
  useEffect(() => {
    if (open && templates.length > 0 && !selectedTemplate) {
      setSelectedTemplate(templates[0]);
      const firstCat = templates[0]?.category;
      if (firstCat) {
        setExpandedCategories((prev) => ({ ...prev, [firstCat]: true }));
      }
    }
  }, [open, templates, selectedTemplate]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpenId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const categoryIcons: Record<string, string> = {
    [t('template.team')]: '\uD83E\uDD1D',
    [t('template.personal')]: '\uD83D\uDC64',
    [t('template.basic')]: '\uD83D\uDCE6',
  };

  const myTemplates = React.useMemo(() => {
    return templates.filter((tpl) => !tpl.isSystem);
  }, [templates]);

  const filteredGrouped = React.useMemo(() => {
    const groups: Record<string, Template[]> = {};
    templates.forEach((tpl) => {
      const cat = tpl.category || t('template.default');
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(tpl);
    });
    return groups;
  }, [templates]);

  const toggleCategory = (category: string) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [category]: !prev[category],
    }));
  };

  const handleUseTemplate = async () => {
    const tpl = activeTab === 'my' ? selectedMyTemplate : selectedTemplate;
    if (!tpl) return;
    try {
      const note = await useTemplate({ id: tpl.id, lang }).unwrap();
      message.success(t('template.createSuccess'));
      onClose();
      navigate(`/editor/${note.id}`);
    } catch {
      message.error(t('template.createFailed'));
    }
  };

  const handleDeleteTemplate = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await deleteTemplate(id).unwrap();
      message.success(t('template.deleteSuccess'));
      if (selectedMyTemplate?.id === id) {
        setSelectedMyTemplate(null);
      }
      setDropdownOpenId(null);
    } catch {
      message.error(t('template.deleteFailed'));
    }
  };

  const handleEditTemplate = (tpl: Template, e: React.MouseEvent) => {
    e.stopPropagation();
    setDropdownOpenId(null);
    onClose();
    window.open(`/template-editor/${tpl.id}`, '_blank');
  };

  const handleNewTemplate = () => {
    onClose();
    window.open('/template-editor/new', '_blank');
  };

  const defaultPreviewHtml = `<h1>会议记录</h1>
    <div style="background:#f8f9fa;border-radius:8px;padding:16px 20px;margin:20px 0;">
      <p style="margin:6px 0;color:#718096;">参会人：@提及</p>
      <p style="margin:6px 0;color:#718096;">会议时间：2022-01-20</p>
      <p style="margin:6px 0;color:#718096;">会议地点：6 号会议室</p>
    </div>
    <h2>会前材料</h2>
    <p>不开没有准备的会。基于材料提前异步沟通，可以给会议带来惊人的提效。</p>
    <h2>会议议题</h2>
    <ul><li>议题1...</li><li>议题2...</li><li>议题3...</li></ul>
    <h2>待办事项</h2>
    <ul><li>待办1 - 负责人 - 截止日期</li><li>待办2 - 负责人 - 截止日期</li></ul>
    <h2>会议总结</h2>
    <p>总结内容...</p>`;

  const previewContent = activeTab === 'my'
    ? (selectedMyTemplate?.content || '')
    : (selectedTemplate?.content || defaultPreviewHtml);

  const isMyEmpty = activeTab === 'my' && myTemplates.length === 0;
  const isMyHas = activeTab === 'my' && myTemplates.length > 0;

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={960}
      centered
      destroyOnClose
      className="template-modal"
    >
      <div className="template-modal-body">
        <div className="template-preview-side">
          {isMyEmpty ? (
            <div className="tpl-my-guide">
              <h2 className="tpl-my-guide-title">{t('template.guideTitle')}</h2>
              <p className="tpl-my-guide-method">
                {t('template.guideMethod1')} <span className="tpl-my-guide-link" onClick={handleNewTemplate}>{t('template.guideMethod1End')}</span>
              </p>
              <p className="tpl-my-guide-method">
                {t('template.guideMethod2')} <strong>⋯</strong> {t('template.guideMethod2End')}
              </p>
              <div className="tpl-my-guide-illustration">
                <div className="guide-doc">
                  <div className="guide-doc-line w80" />
                  <div className="guide-doc-line w60" />
                  <div className="guide-doc-line w40" />
                  <div className="guide-doc-line w50" />
                </div>
                <div className="guide-menu">
                  <div className="guide-menu-item">
                    <span className="guide-menu-icon">⋯</span>
                  </div>
                  <div className="guide-menu-item highlight">
                    <span className="guide-menu-icon">📋</span> {t('template.saveAsTemplate')}
                  </div>
                </div>
                <div className="guide-cursor">🖱</div>
              </div>
            </div>
          ) : isMyHas && !selectedMyTemplate ? (
            <div className="tpl-my-empty-state">
              <div className="tpl-my-empty-icon">📄</div>
              <div className="tpl-my-empty-text">{t('template.previewEmpty')}</div>
            </div>
          ) : previewContent ? (
            <div
              className="template-preview-content"
              dangerouslySetInnerHTML={{ __html: previewContent }}
            />
          ) : (
            <div className="tpl-my-empty-state">
              <div className="tpl-my-empty-icon">📄</div>
              <div className="tpl-my-empty-text">{t('template.noContent')}</div>
            </div>
          )}
        </div>

        <div className="template-options-side">
          <div className="template-options-header">
            <span className="template-options-icon">🎨</span>
            <h2>{t('template.title')}</h2>
          </div>

          <button
            className={`template-use-btn ${(!selectedTemplate && !selectedMyTemplate) ? 'disabled' : ''}`}
            onClick={handleUseTemplate}
            disabled={(!selectedTemplate && !selectedMyTemplate) || usingTemplate}
          >
            {usingTemplate ? '...' : t('template.use')}
          </button>

          <div className="template-tabs">
            <div
              className={`template-tab ${activeTab === 'recommend' ? 'active' : ''}`}
              onClick={() => { setActiveTab('recommend'); setSelectedMyTemplate(null); }}
            >
              {t('template.recommend')}
            </div>
            <div
              className={`template-tab ${activeTab === 'my' ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('my');
                if (!selectedMyTemplate && myTemplates.length > 0) {
                  setSelectedMyTemplate(myTemplates[0]);
                }
              }}
            >
              {t('template.my')}
            </div>
          </div>

          {activeTab === 'recommend' && (
            <div className="template-categories">
              {isLoading ? (
                <div className="template-loading"><Spin /></div>
              ) : Object.keys(filteredGrouped).length === 0 ? (
                <div className="tpl-my-empty-state">
                  <div className="tpl-my-empty-icon">📄</div>
                  <div className="tpl-my-empty-text">{t('template.noTemplates')}</div>
                </div>
              ) : (
                Object.entries(filteredGrouped).map(([category, items]) => (
                  <div key={category} className={`category-group ${expandedCategories[category] ? 'expanded' : ''}`}>
                    <div className="category-header" onClick={() => toggleCategory(category)}>
                      <span className="category-arrow">▶</span>
                      <span className="category-header-icon">{categoryIcons[category] || '📁'}</span>
                      <span className="category-header-label">{category}</span>
                    </div>
                    <div className="category-items">
                      {items.map((tpl) => (
                        <div
                          key={tpl.id}
                          className={`template-item ${selectedTemplate?.id === tpl.id ? 'active' : ''}`}
                          onClick={() => setSelectedTemplate(tpl)}
                        >
                          <span className="template-item-icon">{tpl.icon || '📄'}</span>
                          <span className="template-item-name">{tpl.name}</span>
                          <span className="template-item-arrow">›</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'my' && (
            <div className="template-categories">
              {isLoading ? (
                <div className="template-loading"><Spin /></div>
              ) : myTemplates.length === 0 ? (
                <div className="tpl-my-empty">
                  <div className="tpl-my-empty-icon">📄</div>
                  <div className="tpl-my-empty-text">{t('template.noTemplates')}</div>
                </div>
              ) : (
                <>
                  <div ref={dropdownRef}>
                    {myTemplates.map((tpl) => (
                      <div
                        key={tpl.id}
                        className={`my-tpl-card ${selectedMyTemplate?.id === tpl.id ? 'active' : ''}`}
                        onClick={() => {
                          setSelectedMyTemplate(tpl);
                          setDropdownOpenId(null);
                        }}
                      >
                        <span className="my-tpl-icon">{tpl.icon || '📄'}</span>
                        <span className="my-tpl-name">{tpl.name}</span>
                        <div className="my-tpl-dropdown-wrapper">
                          <button
                            className="my-tpl-more"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDropdownOpenId(dropdownOpenId === tpl.id ? null : tpl.id);
                            }}
                          >
                            ⋯
                          </button>
                          {dropdownOpenId === tpl.id && (
                            <div className="my-tpl-dropdown-menu">
                              <div className="my-tpl-dropdown-item" onClick={(e) => handleEditTemplate(tpl, e)}>
                                <EditOutlined /> {t('template.edit')}
                              </div>
                              <div className="my-tpl-dropdown-item danger" onClick={(e) => handleDeleteTemplate(tpl.id, e)}>
                                <DeleteOutlined /> {t('template.delete')}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <button className="new-tpl-btn" onClick={handleNewTemplate}>
                    <PlusOutlined /> {t('template.newTemplate')}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default TemplateDrawer;
