// ==================== i18n System ====================
const i18nData = {
    zh: {
        // Login
        'login.title': 'Full Notebook',
        'login.subtitle': '智能协作，高效记录',
        'login.email': '邮箱',
        'login.emailPlaceholder': '请输入邮箱',
        'login.password': '密码',
        'login.passwordPlaceholder': '请输入密码',
        'login.rememberMe': '记住我',
        'login.forgotPassword': '忘记密码？',
        'login.signIn': '登录',
        'login.orContinueWith': '或使用以下方式登录',
        'login.signUpPrompt': '还没有账号？',
        'login.signUp': '立即注册',
        // Nav
        'nav.home': '全部笔记',
        'nav.favorites': '收藏',
        'nav.collaborate': '协作',
        'nav.archive': '归档',
        'nav.settings': '设置',
        // Home
        'home.greeting': '你好, John',
        'home.subtitle': '今天想记录点什么?',
        'home.newNote': '新建笔记',
        'home.newNoteDesc': '空白笔记、Markdown',
        'home.templates': '模板中心',
        'home.templatesDesc': '从模板快速创建',
        'home.aiWrite': 'AI 写作',
        'home.aiWriteDesc': '智能助手辅助创作',
        'home.recentNotes': '最近笔记',
        'home.filterEdited': '编辑过',
        'home.filterViewed': '浏览过',
        'home.filterAll': '全部',
        'home.searchPlaceholder': '搜索笔记...',
        // Notes sidebar
        'notes.searchPlaceholder': '搜索笔记...',
        'notes.newNote': '新建笔记',
        'notes.title': '笔记列表',
        // Content
        'content.allNotes': '全部笔记',
        'content.notesCount': '{count} 篇笔记',
        'content.recent': '最近编辑',
        'content.created': '创建时间',
        'content.titleSort': '标题排序',
        // Editor
        'editor.back': '返回',
        'editor.share': '分享',
        'editor.save': '保存',
        'editor.saving': '保存中...',
        'editor.saved': '已保存',
        'editor.searchPlaceholder': '搜索笔记...',
        'editor.words': '字数',
        'editor.chars': '字符',
        'editor.readTime': '预计阅读',
        'editor.minutes': '分钟',
        'editor.collaborating': '协作中',
        // Note items
        'note.1.title': '产品需求文档 v2.0',
        'note.1.preview': '本文档定义了 Full Notebook 产品的核心功能需求...',
        'note.2.title': '前端技术选型笔记',
        'note.2.preview': 'React + TypeScript + Vite 是目前最佳的前端开发组合...',
        'note.3.title': '会议纪要 - 2024.03.15',
        'note.3.preview': '参会人员：张明、李华、王芳。讨论了 Q2 产品路线图...',
        'note.4.title': '读书笔记 - 《原子习惯》',
        'note.4.preview': '核心观点：习惯的养成不在于目标，而在于系统...',
        'note.5.title': 'API 设计规范',
        'note.5.preview': 'RESTful API 设计原则：资源命名使用名词复数...',
        'note.6.title': '周报模板',
        'note.6.preview': '本周完成：1. 完成用户认证模块开发 2. 修复了 3 个 bug...',
        'note.7.title': '数据库设计文档',
        'note.7.preview': '用户表、笔记表、标签表的详细设计...',
        'note.8.title': 'Bug 报告：登录流程',
        'note.8.preview': '用户在登录时遇到间歇性 500 错误...',
        // Tags
        'tag.work': '工作',
        'tag.project': '项目',
        'tag.learning': '学习',
        'tag灵感': '灵感',
        'tag.todo': '待办',
        // Time
        'time.justNow': '刚刚',
        'time.minutesAgo': '{n} 分钟前',
        'time.hoursAgo': '{n} 小时前',
        'time.yesterday': '昨天',
        'time.daysAgo': '{n} 天前',
        'time.weekAgo': '1 周前',
        'time.weeksAgo': '{n} 周前',
        // Collab
        'collab.peopleCollabing': '{n} 人协作中',
        // Misc
        'misc.gridView': '网格视图',
        'misc.listView': '列表视图',
    },
    en: {
        // Login
        'login.title': 'Full Notebook',
        'login.subtitle': 'Smart collaboration, efficient notes',
        'login.email': 'Email',
        'login.emailPlaceholder': 'Enter your email',
        'login.password': 'Password',
        'login.passwordPlaceholder': 'Enter your password',
        'login.rememberMe': 'Remember me',
        'login.forgotPassword': 'Forgot password?',
        'login.signIn': 'Sign In',
        'login.orContinueWith': 'or continue with',
        'login.signUpPrompt': "Don't have an account?",
        'login.signUp': 'Sign up',
        // Nav
        'nav.home': 'All Notes',
        'nav.favorites': 'Favorites',
        'nav.collaborate': 'Collaborate',
        'nav.archive': 'Archive',
        'nav.settings': 'Settings',
        // Home
        'home.greeting': 'Hello, John',
        'home.subtitle': 'What do you want to write today?',
        'home.newNote': 'New Note',
        'home.newNoteDesc': 'Blank note, Markdown',
        'home.templates': 'Templates',
        'home.templatesDesc': 'Create from templates',
        'home.aiWrite': 'AI Write',
        'home.aiWriteDesc': 'AI assistant for writing',
        'home.recentNotes': 'Recent Notes',
        'home.filterEdited': 'Edited',
        'home.filterViewed': 'Viewed',
        'home.filterAll': 'All',
        'home.searchPlaceholder': 'Search notes...',
        // Notes sidebar
        'notes.searchPlaceholder': 'Search notes...',
        'notes.newNote': 'New note',
        'notes.title': 'Notes',
        // Content
        'content.allNotes': 'All Notes',
        'content.notesCount': '{count} notes',
        'content.recent': 'Recent',
        'content.created': 'Created',
        'content.titleSort': 'Title',
        // Editor
        'editor.back': 'Back',
        'editor.share': 'Share',
        'editor.save': 'Save',
        'editor.saving': 'Saving...',
        'editor.saved': 'Saved',
        'editor.searchPlaceholder': 'Search notes...',
        'editor.words': 'Words',
        'editor.chars': 'Chars',
        'editor.readTime': 'Read time',
        'editor.minutes': 'min',
        'editor.collaborating': 'Collaborating',
        // Note items
        'note.1.title': 'Product Requirements v2.0',
        'note.1.preview': 'This document defines the core feature requirements...',
        'note.2.title': 'Frontend Tech Stack Notes',
        'note.2.preview': 'React + TypeScript + Vite is the best frontend combo...',
        'note.3.title': 'Meeting Notes - 2024.03.15',
        'note.3.preview': 'Attendees: John, Li Hua, Wang Fang. Discussed Q2 roadmap...',
        'note.4.title': 'Reading Notes: Atomic Habits',
        'note.4.preview': 'Key insight: Habit formation is about systems, not goals...',
        'note.5.title': 'API Design Guidelines',
        'note.5.preview': 'RESTful API principles: use plural nouns for resources...',
        'note.6.title': 'Weekly Report Template',
        'note.6.preview': 'This week: 1. Completed auth module 2. Fixed 3 bugs...',
        'note.7.title': 'Database Design Doc',
        'note.7.preview': 'Detailed design for users, notes, and tags tables...',
        'note.8.title': 'Bug Report: Login Flow',
        'note.8.preview': 'Users experiencing intermittent 500 errors on login...',
        // Tags
        'tag.work': 'Work',
        'tag.project': 'Project',
        'tag.learning': 'Learning',
        'tag.inspiration': 'Inspiration',
        'tag.todo': 'Todo',
        // Time
        'time.justNow': 'Just now',
        'time.minutesAgo': '{n} min ago',
        'time.hoursAgo': '{n}h ago',
        'time.yesterday': 'Yesterday',
        'time.daysAgo': '{n} days ago',
        'time.weekAgo': '1 week ago',
        'time.weeksAgo': '{n} weeks ago',
        // Collab
        'collab.peopleCollabing': '{n} people collaborating',
        // Misc
        'misc.gridView': 'Grid view',
        'misc.listView': 'List view',
    }
};

let currentLang = localStorage.getItem('notebook-lang') || 'zh';

function t(key, params = {}) {
    let text = i18nData[currentLang][key] || i18nData['zh'][key] || key;
    for (const [k, v] of Object.entries(params)) {
        text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), v);
    }
    return text;
}

function applyTranslations() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        const params = {};
        if (el.dataset.count !== undefined) params.count = el.dataset.count;
        if (el.dataset.n !== undefined) params.n = el.dataset.n;
        el.textContent = t(key, params);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        el.placeholder = t(el.getAttribute('data-i18n-placeholder'));
    });
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
        el.title = t(el.getAttribute('data-i18n-title'));
    });
    document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
    const langBtn = document.getElementById('lang-toggle');
    if (langBtn) langBtn.textContent = currentLang === 'zh' ? 'EN' : '中';
}

function toggleLang() {
    currentLang = currentLang === 'zh' ? 'en' : 'zh';
    localStorage.setItem('notebook-lang', currentLang);
    applyTranslations();
}

// ==================== App Logic ====================
document.addEventListener('DOMContentLoaded', function() {
    // Apply saved language
    applyTranslations();

    // Language toggle
    const langToggle = document.getElementById('lang-toggle');
    if (langToggle) {
        langToggle.addEventListener('click', toggleLang);
    }

    // Sidebar toggle (default: expanded)
    const allSidebars = document.querySelectorAll('.sidebar-nav-panel');
    const savedSidebar = localStorage.getItem('notebook-sidebar-expanded');
    if (savedSidebar === null) {
        localStorage.setItem('notebook-sidebar-expanded', 'true');
    } else if (savedSidebar === 'false') {
        allSidebars.forEach(s => s.classList.remove('expanded'));
    }

    document.querySelectorAll('.nav-toggle-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            allSidebars.forEach(s => s.classList.toggle('expanded'));
            const isExpanded = document.querySelector('.sidebar-nav-panel.expanded');
            localStorage.setItem('notebook-sidebar-expanded', isExpanded ? 'true' : 'false');
        });
    });

    // Pages
    const loginPage = document.getElementById('login-page');
    const appPage = document.getElementById('app-page');
    const editorPage = document.getElementById('editor-page');
    const loginForm = document.querySelector('.login-form');

    if (loginForm) {
        loginForm.addEventListener('submit', function(e) {
            e.preventDefault();
            loginPage.classList.remove('active');
            appPage.classList.add('active');
        });
    }

    // Note rows in table
    document.querySelectorAll('.note-row').forEach(item => {
        item.addEventListener('click', function() {
            const noteId = this.dataset.noteId;
            const title = this.querySelector('.note-row-title').textContent;
            const titleInput = document.getElementById('editor-title');
            if (titleInput) titleInput.value = title;
            appPage.classList.remove('active');
            editorPage.classList.add('active');
        });
    });

    // Back to list
    const backBtn = document.getElementById('editor-back-btn');
    if (backBtn) {
        backBtn.addEventListener('click', function() {
            editorPage.classList.remove('active');
            appPage.classList.add('active');
        });
    }

    // Nav items
    document.querySelectorAll('.nav-item, .nav-icon-item').forEach(item => {
        item.addEventListener('click', function(e) {
            e.preventDefault();
            document.querySelectorAll('.nav-item, .nav-icon-item').forEach(i => i.classList.remove('active'));
            this.classList.add('active');
        });
    });

    // Editor sidebar note rows
    document.querySelectorAll('.editor-notes-list .note-row').forEach(item => {
        item.addEventListener('click', function() {
            const title = this.querySelector('.note-row-title').textContent;
            const titleInput = document.getElementById('editor-title-input');
            if (titleInput) titleInput.value = title;
            document.querySelectorAll('.editor-notes-list .note-row').forEach(n => n.classList.remove('active'));
            this.classList.add('active');
        });
    });

    // Toolbar buttons
    document.querySelectorAll('.toolbar-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            this.classList.toggle('active');
        });
    });

    // Save button
    const saveBtn = document.getElementById('save-btn');
    const saveStatus = document.getElementById('save-status');
    if (saveBtn && saveStatus) {
        saveBtn.addEventListener('click', function() {
            saveStatus.innerHTML = `<span class="save-spinner"></span> ${t('editor.saving')}`;
            saveStatus.classList.add('saving');
            setTimeout(() => {
                saveStatus.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" stroke-linecap="round" stroke-linejoin="round"/><polyline points="22 4 12 14.01 9 11.01"/></svg> ${t('editor.saved')}`;
                saveStatus.classList.remove('saving');
            }, 1000);
        });
    }

    // Copy button
    document.querySelectorAll('.copy-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            const code = this.closest('.code-block').querySelector('code');
            if (code) {
                navigator.clipboard.writeText(code.textContent).then(() => {
                    this.textContent = currentLang === 'zh' ? '已复制' : 'Copied';
                    setTimeout(() => {
                        this.textContent = currentLang === 'zh' ? '复制' : 'Copy';
                    }, 2000);
                });
            }
        });
    });

    // Search
    const searchInput = document.getElementById('sidebar-search-input') || document.getElementById('notes-search-input') || document.getElementById('search-input');
    if (searchInput) {
        searchInput.addEventListener('input', function() {
            const query = this.value.toLowerCase();
            document.querySelectorAll('.note-row').forEach(item => {
                const title = (item.querySelector('.note-row-title') || {}).textContent || '';
                item.style.display = title.toLowerCase().includes(query) ? '' : 'none';
            });
        });
    }

    // Filter tabs
    document.querySelectorAll('.filter-tab').forEach(tab => {
        tab.addEventListener('click', function() {
            document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
            this.classList.add('active');
        });
    });

    // New note (quick action card)
    const newNoteCard = document.getElementById('new-note-card');
    if (newNoteCard) {
        newNoteCard.addEventListener('click', function() {
            const titleInput = document.getElementById('editor-title');
            if (titleInput) titleInput.value = currentLang === 'zh' ? '无标题笔记' : 'Untitled Note';
            appPage.classList.remove('active');
            editorPage.classList.add('active');
        });
    }

    // New note (button)
    document.querySelectorAll('[id*="new-note"], [id*="add-note"]').forEach(btn => {
        btn.addEventListener('click', function() {
            const titleInput = document.getElementById('editor-title');
            if (titleInput) titleInput.value = currentLang === 'zh' ? '无标题笔记' : 'Untitled Note';
            appPage.classList.remove('active');
            editorPage.classList.add('active');
        });
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', function(e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 's') {
            e.preventDefault();
            if (saveBtn) saveBtn.click();
        }
        if (e.key === 'Escape' && editorPage.classList.contains('active')) {
            if (backBtn) backBtn.click();
        }
    });
});
