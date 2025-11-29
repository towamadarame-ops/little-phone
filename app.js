/* app.js
   — 已移除 colorThemes / defaultIcons / defaultWidgetSettings / compressImage 定义（由 config.js / utils.js 提供）
   — DB 名称已更改为 VirtualChatDB（迁移逻辑保留）
   — 保留所有 showToast 调用并提供回退实现（若项目另有实现，不会被覆盖）
*/

/* --- 回退的 showToast（如果项目里已有同名实现，这里不会覆盖） --- */
if (!window.showToast) {
    window.showToast = (message = '', options = {}) => {
        try {
            // 简单 DOM toast 回退实现：在 body 中插入 .toast 元素（短时显示）
            let toast = document.querySelector('.toast.appjs-fallback');
            if (!toast) {
                toast = document.createElement('div');
                toast.className = 'toast appjs-fallback simple';
                toast.style.position = 'fixed';
                toast.style.left = '50%';
                toast.style.transform = 'translateX(-50%)';
                toast.style.bottom = '90px';
                toast.style.zIndex = 9999;
                toast.style.padding = '10px 14px';
                toast.style.borderRadius = '12px';
                toast.style.boxShadow = '0 6px 20px rgba(0,0,0,0.15)';
                toast.style.transition = 'opacity 0.35s';
                toast.style.opacity = '0';
                toast.style.background = 'rgba(0,0,0,0.75)';
                toast.style.color = '#fff';
                document.body.appendChild(toast);
            }
            toast.textContent = message;
            toast.style.opacity = '1';
            clearTimeout(window.__appjs_toast_timeout__);
            window.__appjs_toast_timeout__ = setTimeout(() => {
                toast.style.opacity = '0';
            }, options.duration || 2000);
        } catch (e) {
            // 无 DOM 或其他错误：静默处理
            console.log('[showToast]', message);
        }
    };
}

/* Helpers to read config & utils from global scope (config.js / utils.js should set these) */
const _getConfig = (key, def = undefined) => {
    if (window && window[key] !== undefined) return window[key];
    return def;
};

const colorThemes = _getConfig('colorThemes', null);
const defaultIcons = _getConfig('defaultIcons', null);
const defaultWidgetSettings = _getConfig('defaultWidgetSettings', null);
const compressImage = (window && window.compressImage) ? window.compressImage : null;

/* Safety checks */
if (!colorThemes) {
    console.warn('app.js: colorThemes not found on window. Make sure config.js provides window.colorThemes.');
}
if (!defaultIcons) {
    console.warn('app.js: defaultIcons not found on window. Make sure config.js provides window.defaultIcons.');
}
if (!defaultWidgetSettings) {
    console.warn('app.js: defaultWidgetSettings not found on window. Make sure config.js provides window.defaultWidgetSettings.');
}
if (!compressImage) {
    console.warn('app.js: compressImage not found on window. Make sure utils.js provides window.compressImage.');
}

/* --- 主逻辑 --- */
document.addEventListener('DOMContentLoaded', () => {
    // DOM 元素快速引用（只列举关键元素，页面上若有更多可按需扩展）
    const chatListScreen = document.getElementById('chat-list-screen');
    const chatRoomScreen = document.getElementById('chat-room-screen');
    const homeScreen = document.getElementById('home-screen');
    const customizeForm = document.getElementById('customize-form');
    const worldBookSelectionModal = document.getElementById('world-book-selection-modal');
    const worldBookSelectionList = document.getElementById('world-book-selection-list');
    const clearChatHistoryBtn = document.getElementById('clear-chat-history-btn');
    const saveWorldBookSelectionBtn = document.getElementById('save-world-book-selection-btn');

    // 全局数据容器（内存）
    let db = {
        characters: [],
        groups: [],
        worldBooks: [],
        myStickers: [],
        globalSettings: {}
    };

    let currentChatId = null;
    let currentChatType = 'private'; // 'private' | 'group'
    let loadingBtn = false;

    /* --- Dexie DB Setup (数据库名已改为 VirtualChatDB) --- */
    try {
        const dexieDB = new Dexie('VirtualChatDB');
        window._virtualChatDexie = dexieDB; // 暴露以便调试/其他模块使用

        dexieDB.version(1).stores({
            storage: 'key, value'
        });

        dexieDB.version(2).stores({
            characters: '&id',
            groups: '&id',
            worldBooks: '&id',
            myStickers: '&id',
            globalSettings: 'key'
        }).upgrade(async tx => {
            // 迁移：如果存在老的存储 key（旧版可能使用中文 key），尝试迁移
            try {
                const oldKeyCandidates = ['章鱼喷墨机', '章鱼喷墨', 'octopus_backup'];
                for (const k of oldKeyCandidates) {
                    const oldData = await tx.table('storage').get(k);
                    if (oldData && oldData.value) {
                        const data = JSON.parse(oldData.value);
                        if (data.characters) await tx.table('characters').bulkPut(data.characters);
                        if (data.groups) await tx.table('groups').bulkPut(data.groups);
                        if (data.worldBooks) await tx.table('worldBooks').bulkPut(data.worldBooks);
                        if (data.myStickers) await tx.table('myStickers').bulkPut(data.myStickers);

                        // 抽取可迁移的 global settings（尽量不覆盖已有 key）
                        const settingsToMigrate = {
                            apiSettings: data.apiSettings || {},
                            wallpaper: data.wallpaper || '',
                            homeScreenMode: data.homeScreenMode || '',
                            fontUrl: data.fontUrl || '',
                            customIcons: data.customIcons || {},
                            apiPresets: data.apiPresets || [],
                            bubbleCssPresets: data.bubbleCssPresets || [],
                            myPersonaPresets: data.myPersonaPresets || [],
                            globalCss: data.globalCss || '',
                            globalCssPresets: data.globalCssPresets || [],
                            homeSignature: data.homeSignature || '',
                            forumPosts: data.forumPosts || [],
                            forumBindings: data.forumBindings || {},
                            pomodoroTasks: data.pomodoroTasks || [],
                            pomodoroSettings: data.pomodoroSettings || {},
                            insWidgetSettings: data.insWidgetSettings || {},
                            homeWidgetSettings: data.homeWidgetSettings || (defaultWidgetSettings || {})
                        };
                        const settingsPromises = Object.entries(settingsToMigrate).map(([key, value]) =>
                            tx.table('globalSettings').put({ key, value })
                        );
                        await Promise.all(settingsPromises);
                        await tx.table('storage').delete(k);
                        console.log('Migration of key', k, 'completed');
                    }
                }
            } catch (err) {
                console.error('DB upgrade migration error:', err);
            }
        });

        /* helper: saveData 将整个 in-memory db 写入 Dexie 各表 */
        async function saveData() {
            try {
                await dexieDB.transaction('rw', dexieDB.tables, async () => {
                    if (db.characters && db.characters.length) {
                        await dexieDB.table('characters').bulkPut(db.characters);
                    }
                    if (db.groups && db.groups.length) {
                        await dexieDB.table('groups').bulkPut(db.groups);
                    }
                    if (db.worldBooks && db.worldBooks.length) {
                        await dexieDB.table('worldBooks').bulkPut(db.worldBooks);
                    }
                    if (db.myStickers && db.myStickers.length) {
                        await dexieDB.table('myStickers').bulkPut(db.myStickers);
                    }
                    // 全局设置以 key-value 存储
                    if (db.globalSettings) {
                        const entries = Object.entries(db.globalSettings);
                        for (const [key, value] of entries) {
                            await dexieDB.table('globalSettings').put({ key, value });
                        }
                    }
                });
            } catch (e) {
                console.error('saveData error:', e);
            }
        }

        async function loadAllData() {
            try {
                const [characters, groups, worldBooks, myStickers, globalSettings] = await Promise.all([
                    dexieDB.table('characters').toArray().catch(() => []),
                    dexieDB.table('groups').toArray().catch(() => []),
                    dexieDB.table('worldBooks').toArray().catch(() => []),
                    dexieDB.table('myStickers').toArray().catch(() => []),
                    dexieDB.table('globalSettings').toArray().catch(() => [])
                ]);
                db.characters = characters || [];
                db.groups = groups || [];
                db.worldBooks = worldBooks || [];
                db.myStickers = myStickers || [];
                db.globalSettings = {};
                (globalSettings || []).forEach(item => {
                    db.globalSettings[item.key] = item.value;
                });
            } catch (err) {
                console.error('loadAllData error:', err);
            }
        }

        // 开始加载数据并初始化 UI
        (async () => {
            await loadAllData();
            initUI();
            renderChatList();
            setupHomeScreen();
        })();

    } catch (err) {
        console.error('Dexie init failed:', err);
        showToast('本地数据库初始化失败');
    }

    /* ---------------- UI / 渲染函数 ---------------- */

    function initUI() {
        // 绑定全局按钮行为等
        // 清空聊天示例：保留清空按钮的处理
        if (clearChatHistoryBtn) {
            clearChatHistoryBtn.addEventListener('click', async () => {
                const character = db.characters.find(c => c.id === currentChatId);
                if (!character) return;
                if (confirm(`确定要清空与“${character.remarkName || '该用户'}”的聊天记录吗？此操作无法撤销。`)) {
                    character.history = [];
                    await saveData();
                    renderMessages(false, true);
                    renderChatList();
                    showToast('聊天记录已清空');
                }
            });
        }

        if (saveWorldBookSelectionBtn) {
            saveWorldBookSelectionBtn.addEventListener('click', async () => {
                const selectedIds = Array.from(worldBookSelectionList.querySelectorAll('.item-checkbox:checked')).map(input => input.value);
                if (currentChatType === 'private') {
                    const character = db.characters.find(c => c.id === currentChatId);
                    if (character) character.worldBookIds = selectedIds;
                } else if (currentChatType === 'group') {
                    const group = db.groups.find(g => g.id === currentChatId);
                    if (group) group.worldBookIds = selectedIds;
                }
                await saveData();
                worldBookSelectionModal?.classList.remove('visible');
                showToast('已保存世界书选择');
            });
        }

        // 头像 / 背景 上传监听（引用 compressImage）
        const settingCharAvatarUpload = document.getElementById('setting-char-avatar-upload');
        const settingMyAvatarUpload = document.getElementById('setting-my-avatar-upload');
        const settingChatBgUpload = document.getElementById('setting-chat-bg-upload');

        if (settingCharAvatarUpload) {
            settingCharAvatarUpload.addEventListener('change', async (e) => {
                const file = e.target.files[0];
                if (file) {
                    if (!compressImage) {
                        showToast('图片处理函数不可用，请确保 utils.js 已加载');
                        return;
                    }
                    try {
                        const compressedUrl = await compressImage(file, { quality: 0.8, maxWidth: 400, maxHeight: 400 });
                        const preview = document.getElementById('setting-char-avatar-preview');
                        if (preview) preview.src = compressedUrl;
                    } catch (error) {
                        console.error(error);
                        showToast('头像压缩失败，请重试');
                    }
                }
            });
        }
        if (settingMyAvatarUpload) {
            settingMyAvatarUpload.addEventListener('change', async (e) => {
                const file = e.target.files[0];
                if (file) {
                    if (!compressImage) {
                        showToast('图片处理函数不可用，请确保 utils.js 已加载');
                        return;
                    }
                    try {
                        const compressedUrl = await compressImage(file, { quality: 0.8, maxWidth: 400, maxHeight: 400 });
                        const preview = document.getElementById('setting-my-avatar-preview');
                        if (preview) preview.src = compressedUrl;
                    } catch (error) {
                        console.error(error);
                        showToast('头像压缩失败，请重试');
                    }
                }
            });
        }
        if (settingChatBgUpload) {
            settingChatBgUpload.addEventListener('change', async (e) => {
                const file = e.target.files[0];
                if (file) {
                    if (!compressImage) {
                        showToast('图片处理函数不可用，请确保 utils.js 已加载');
                        return;
                    }
                    const char = db.characters.find(c => c.id === currentChatId);
                    if (!char) { showToast('未选中角色'); return; }
                    try {
                        const compressedUrl = await compressImage(file, { quality: 0.85, maxWidth: 1080, maxHeight: 1920 });
                        char.chatBg = compressedUrl;
                        if (chatRoomScreen) chatRoomScreen.style.backgroundImage = `url(${compressedUrl})`;
                        await saveData();
                        showToast('聊天背景已更换');
                    } catch (error) {
                        console.error(error);
                        showToast('背景压缩失败，请重试');
                    }
                }
            });
        }

        // 自定义表单（小部件/图标/样式）变化监听（示例）
        if (customizeForm) {
            customizeForm.addEventListener('change', async (e) => {
                if (e.target && e.target.matches('.widget-upload-input')) {
                    const file = e.target.files[0];
                    if (!file) return;
                    if (!compressImage) {
                        showToast('图片处理函数不可用，请确保 utils.js 已加载');
                        return;
                    }
                    try {
                        const compressedUrl = await compressImage(file, { quality: 0.8, maxWidth: 800, maxHeight: 800 });
                        const widgetInputId = e.target.dataset.widgetTarget ? `widget-input-${e.target.dataset.widgetTarget}` : null;
                        if (widgetInputId) {
                            const inputEl = document.getElementById(widgetInputId);
                            if (inputEl) {
                                inputEl.value = compressedUrl;
                                inputEl.dispatchEvent(new Event('input', { bubbles: true }));
                                showToast('图片已上传并压缩');
                            }
                        }
                    } catch (err) {
                        console.error(err);
                        showToast('图片压缩失败，请重试');
                    } finally {
                        e.target.value = null;
                    }
                }
            });
        }
    }

    /* 渲染聊天列表（简化示例） */
    function renderChatList() {
        try {
            const listContainer = document.querySelector('#chat-list-screen .list-container');
            if (!listContainer) return;
            listContainer.innerHTML = '';
            (db.characters || []).forEach(char => {
                const item = document.createElement('li');
                item.className = 'list-item chat-item';
                item.dataset.id = char.id;
                const avatar = document.createElement('img');
                avatar.className = 'chat-avatar';
                avatar.src = char.avatar || (defaultIcons && defaultIcons['chat-list-screen'] && defaultIcons['chat-list-screen'].url) || '';
                const details = document.createElement('div');
                details.className = 'item-details';
                details.innerHTML = `<div class="item-details-row"><div><div class="item-name">${char.remarkName || char.name || '未命名'}</div><div class="item-preview">${(char.history && char.history.length) ? (char.history.slice(-1)[0].text || '') : ''}</div></div><div class="pin-badge">${char.pinned ? '置顶' : ''}</div></div>`;
                item.appendChild(avatar);
                item.appendChild(details);
                item.addEventListener('click', () => {
                    openChat(char.id, 'private');
                });
                listContainer.appendChild(item);
            });
        } catch (e) {
            console.error('renderChatList error:', e);
        }
    }

    /* 打开聊天窗口（简化） */
    function openChat(id, type = 'private') {
        currentChatId = id;
        currentChatType = type;
        // 渲染 messages
        renderMessages(true);
        // 切换屏幕
        // ... 视情况实现 DOM 切换
    }

    /* 渲染消息（极简） */
    function renderMessages(scrollToBottom = true, force = false) {
        try {
            const messageArea = document.querySelector('#chat-room-screen .message-area');
            if (!messageArea) return;
            messageArea.innerHTML = '';
            const character = db.characters.find(c => c.id === currentChatId);
            if (!character) {
                messageArea.innerHTML = `<div class="placeholder-text">未选择聊天目标</div>`;
                return;
            }
            (character.history || []).forEach(msg => {
                const wrapper = document.createElement('div');
                wrapper.className = 'message-wrapper ' + (msg.role === 'user' ? 'sent' : 'received');
                const bubble = document.createElement('div');
                bubble.className = 'message-bubble ' + (msg.role === 'user' ? 'sent' : 'received');
                bubble.textContent = msg.text || '';
                wrapper.appendChild(bubble);
                messageArea.appendChild(wrapper);
            });
            if (scrollToBottom) {
                messageArea.scrollTop = messageArea.scrollHeight;
            }
        } catch (err) {
            console.error('renderMessages error:', err);
        }
    }

    /* Home screen / widget setup (部分实现，依赖 defaultWidgetSettings / db.globalSettings.homeWidgetSettings) */
    function setupHomeScreen() {
        try {
            const homeEl = document.getElementById('home-screen');
            if (!homeEl) return;
            const homeWidgetSettings = db.homeWidgetSettings || db.globalSettings.homeWidgetSettings || defaultWidgetSettings || {};
            // 渲染小部件（示例）
            const timeDisplay = document.getElementById('time-display');
            const dateDisplay = document.getElementById('date-display');
            const signatureEl = document.getElementById('widget-signature');
            if (timeDisplay) {
                const updateTime = () => {
                    const now = new Date();
                    timeDisplay.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                    dateDisplay.textContent = now.toLocaleDateString();
                };
                updateTime();
                setInterval(updateTime, 60000);
            }
            if (signatureEl) {
                signatureEl.textContent = homeWidgetSettings.homeSignature || db.globalSettings.homeSignature || '';
            }
        } catch (e) {
            console.error('setupHomeScreen error:', e);
        }
    }

    /* 渲染世界书选择列表（复用） */
    function renderCategorizedWorldBookList(container, worldBooks = [], selectedIds = [], inputNamePrefix = 'wb-select') {
        if (!container) return;
        container.innerHTML = '';
        (worldBooks || []).forEach(wb => {
            const li = document.createElement('li');
            li.className = 'world-book-select-item';
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.className = 'item-checkbox';
            checkbox.value = wb.id;
            checkbox.checked = selectedIds.includes(wb.id);
            const label = document.createElement('label');
            label.textContent = wb.title || '未命名世界书';
            li.appendChild(checkbox);
            li.appendChild(label);
            container.appendChild(li);
        });
    }

    /* 导出完整备份（示例实现，gzip 压缩 如果浏览器支持 CompressionStream） */
    async function createFullBackupData() {
        // 将内存 db（或从 dexie 读取）打包成对象
        const payload = {
            meta: {
                exportedAt: new Date().toISOString(),
                app: 'VirtualChat'
            },
            characters: db.characters || [],
            groups: db.groups || [],
            worldBooks: db.worldBooks || [],
            myStickers: db.myStickers || [],
            globalSettings: db.globalSettings || {}
        };
        return payload;
    }

    async function exportBackup() {
        try {
            showToast('正在准备导出数据.');
            const fullBackupData = await createFullBackupData();
            const jsonString = JSON.stringify(fullBackupData);
            const dataBlob = new Blob([jsonString], { type: 'application/json' });

            // Gzip 压缩（支持的浏览器）
            if ('CompressionStream' in window) {
                const compressionStream = new CompressionStream('gzip');
                const compressedStream = dataBlob.stream().pipeThrough(compressionStream);
                const compressedBlob = await new Response(compressedStream).blob();
                const url = URL.createObjectURL(compressedBlob);
                const a = document.createElement('a');
                const now = new Date();
                const date = now.toISOString().slice(0, 10);
                const time = now.toTimeString().slice(0, 8).replace(/:/g, '');
                a.href = url;
                a.download = `VirtualChat_backup_${date}_${time}.gz`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                showToast('聊天记录导出成功');
            } else {
                // 如果不支持 CompressionStream，导出原始 JSON
                const url = URL.createObjectURL(dataBlob);
                const a = document.createElement('a');
                const now = new Date();
                const date = now.toISOString().slice(0, 10);
                a.href = url;
                a.download = `VirtualChat_backup_${date}.json`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                showToast('聊天记录导出成功（JSON）');
            }
        } catch (e) {
            console.error('exportBackup error:', e);
            showToast('导出失败: ' + (e.message || '未知错误'));
        }
    }

    /* 绑定页面上可能存在的导出按钮（若存在） */
    const backupDataBtn = document.querySelector('button[data-action="backup-data"], #backup-data-btn');
    if (backupDataBtn) {
        backupDataBtn.addEventListener('click', async () => {
            if (loadingBtn) return;
            loadingBtn = true;
            try {
                await exportBackup();
            } finally {
                loadingBtn = false;
            }
        });
    }

    /* 其它功能（番茄钟、论坛、存储分析等）——此处留接口，具体实现会依页面元素和项目需求补全 */
    // 示例：番茄钟设置入口
    function setupPomodoroSettings() {
        const settingsBtn = document.getElementById('pomodoro-focus-settings-btn');
        const settingsSidebar = document.getElementById('pomodoro-settings-sidebar');
        const settingsForm = document.getElementById('pomodoro-settings-form');
        const focusBgUpload = document.getElementById('pomodoro-focus-bg-upload');
        const taskCardBgUpload = document.getElementById('pomodoro-task-card-bg-upload');

        settingsBtn?.addEventListener('click', () => {
            // 以当前任务或全局设置打开侧边设置
            settingsSidebar?.classList.add('open');
        });

        settingsForm?.addEventListener('submit', async (e) => {
            e.preventDefault();
            // 从表单读取并保存
            showToast('已保存专注设置');
            settingsSidebar?.classList.remove('open');
        });

        focusBgUpload?.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                if (!compressImage) {
                    showToast('图片处理函数不可用');
                    return;
                }
                try {
                    const compressedUrl = await compressImage(file, { quality: 0.85, maxWidth: 1080, maxHeight: 1920 });
                    const inputEl = document.getElementById('pomodoro-focus-bg-url');
                    if (inputEl) inputEl.value = compressedUrl;
                    showToast('专注背景已更新，请保存设置');
                } catch (err) {
                    console.error(err);
                    showToast('背景压缩失败');
                }
            }
        });

        taskCardBgUpload?.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                if (!compressImage) {
                    showToast('图片处理函数不可用');
                    return;
                }
                try {
                    const compressedUrl = await compressImage(file, { quality: 0.8, maxWidth: 800, maxHeight: 800 });
                    const inputEl = document.getElementById('pomodoro-task-card-bg-url');
                    if (inputEl) inputEl.value = compressedUrl;
                    showToast('任务卡背景已更新，请保存设置');
                } catch (err) {
                    console.error(err);
                    showToast('图片压缩失败');
                }
            }
        });
    }
    setupPomodoroSettings();

    /* 暴露给外部的 API（可选） */
    window.VirtualChatApp = {
        saveData: async () => {
            if (window._virtualChatDexie) {
                // 触发 app 内部保存（如果 saveData 在闭包内不可见，可扩展）
                try {
                    // 如果内部的 saveData 不可访问，这里尝试从内存中写入 dexie
                    const dexieDB = window._virtualChatDexie;
                    if (dexieDB && db) {
                        // 最简单的写法：覆盖表（谨慎使用）
                        if (db.characters) await dexieDB.table('characters').bulkPut(db.characters);
                        if (db.groups) await dexieDB.table('groups').bulkPut(db.groups);
                        if (db.worldBooks) await dexieDB.table('worldBooks').bulkPut(db.worldBooks);
                        if (db.myStickers) await dexieDB.table('myStickers').bulkPut(db.myStickers);
                        if (db.globalSettings) {
                            for (const [key, value] of Object.entries(db.globalSettings)) {
                                await dexieDB.table('globalSettings').put({ key, value });
                            }
                        }
                    }
                    showToast('已保存（外部触发）');
                } catch (err) {
                    console.error('External saveData error:', err);
                    showToast('保存失败');
                }
            } else {
                showToast('本地数据库不可用');
            }
        },
        exportBackup
    };

}); // DOMContentLoaded end
