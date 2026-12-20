/* EvilArchives Author Studio — 2-Pane AI Chat View (#/writer/ai)
   Story-scoped writer_ai_chat_threads & writer_ai_chat_messages CRUD,
   OpenRouter 24h model catalog cache (8s deadline), streaming writer-openrouter-chat SSE
   with Stop/abort, per-thread model/temp/max-tokens, Copy & Save to Scratchpad.
   Mounts <deep-chat> if registered, otherwise falls back seamlessly to Obsidian composer.
   Context is NEVER injected automatically. */
(function () {
  'use strict';

  var viewState = {
    root: null,
    storyId: '',
    threads: [],
    messages: [],
    models: [],
    activeThreadId: '',
    search: '',
    nextSequence: 0,
    abortController: null,
    chatElement: null,
    settingsTimer: 0,
    loading: false,
    error: '',
    detachFns: [],
    streamBubbleEl: null
  };

  function svg(name, size) {
    return window.StudioIcons ? window.StudioIcons.svg(name, size || 14) : '';
  }

  function h() {
    return window.StudioUI.h.apply(null, arguments);
  }

  function clearDetachers() {
    viewState.detachFns.forEach(function (fn) { try { fn(); } catch (_) {} });
    viewState.detachFns = [];
  }

  function activeThread() {
    return viewState.threads.find(function (t) { return t.id === viewState.activeThreadId; }) || null;
  }

  function persistActiveThreadId() {
    var st = window.StudioState;
    if (!viewState.storyId) return;
    if (viewState.activeThreadId) st.storageSet(st.KEYS.aiActiveThread(viewState.storyId), viewState.activeThreadId);
    else st.storageRemove(st.KEYS.aiActiveThread(viewState.storyId));
  }

  function stopStream() {
    if (viewState.abortController) {
      viewState.abortController.abort();
      viewState.abortController = null;
    }
    window.StudioState.aiStreaming = false;
  }

  async function loadStory(storyId) {
    var st = window.StudioState;
    var rev = ++st.aiLoadRevision;
    stopStream();
    viewState.storyId = storyId || '';
    viewState.threads = [];
    viewState.messages = [];
    viewState.activeThreadId = '';
    viewState.error = '';
    viewState.loading = true;

    if (!storyId) {
      viewState.loading = false;
      return;
    }
    try {
      var threads = await window.StudioDB.listAiThreads(storyId);
      if (rev !== st.aiLoadRevision || storyId !== st.activeStoryId) return;
      viewState.threads = threads || [];
      var savedId = st.storageGet(st.KEYS.aiActiveThread(storyId), '');
      var target = viewState.threads.find(function (t) { return t.id === savedId; }) || viewState.threads[0];
      if (target) await openThread(target.id, true);
    } catch (err) {
      if (rev !== st.aiLoadRevision) return;
      viewState.error = (err && err.message) || 'Writer AI chat schema is unavailable.';
    } finally {
      if (rev === st.aiLoadRevision) viewState.loading = false;
    }
  }

  async function openThread(threadId, skipRender) {
    var st = window.StudioState;
    if (!threadId) return;
    stopStream();
    var thread = viewState.threads.find(function (t) { return t.id === threadId; });
    if (!thread) return;
    var rev = ++st.aiThreadLoadRevision;
    viewState.activeThreadId = threadId;
    persistActiveThreadId();

    try {
      var msgs = await window.StudioDB.listAiMessages(threadId);
      if (rev !== st.aiThreadLoadRevision || threadId !== viewState.activeThreadId) return;
      viewState.messages = msgs || [];
      viewState.nextSequence = viewState.messages.reduce(function (m, msg) { return Math.max(m, (Number(msg.sequence) || 0) + 1); }, 0);
    } catch (err) {
      if (rev !== st.aiThreadLoadRevision) return;
      window.StudioUI.toast((err && err.message) || 'Could not load chat messages.', 'error');
    }
    if (!skipRender) render();
  }

  async function createThread() {
    var st = window.StudioState;
    if (!viewState.storyId) return window.StudioUI.toast('Choose a story first.', 'warn');
    if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
    try {
      var created = await window.StudioDB.saveAiThread(null, {
        story_id: viewState.storyId,
        title: 'New chat',
        model_id: 'openrouter/auto',
        settings: { temperature: 0.7, max_tokens: 4096 }
      });
      viewState.threads.unshift(created);
      viewState.activeThreadId = created.id;
      viewState.messages = [];
      viewState.nextSequence = 0;
      persistActiveThreadId();
      render();
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not create chat.', 'error');
    }
  }

  async function renameThread(thread) {
    if (!thread) return;
    if (window.StudioState.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
    var nextTitle = await window.StudioUI.prompt({
      title: 'Rename chat',
      label: 'Chat title',
      defaultValue: thread.title || 'New chat',
      confirmLabel: 'Rename'
    });
    if (!nextTitle || !nextTitle.trim() || nextTitle.trim() === thread.title) return;
    try {
      var updated = await window.StudioDB.saveAiThread(thread.id, { title: nextTitle.trim().slice(0, 160) });
      viewState.threads = viewState.threads.map(function (t) { return t.id === updated.id ? updated : t; });
      render();
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not rename chat.', 'error');
    }
  }

  async function deleteThread(thread) {
    if (!thread) return;
    if (window.StudioState.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
    var ok = await window.StudioUI.confirm({
      title: 'Delete chat',
      message: 'Delete "' + (thread.title || 'New chat') + '" and all of its messages?',
      confirmLabel: 'Delete chat',
      danger: true
    });
    if (!ok) return;
    if (thread.id === viewState.activeThreadId) stopStream();
    try {
      await window.StudioDB.deleteAiThread(thread.id);
      viewState.threads = viewState.threads.filter(function (t) { return t.id !== thread.id; });
      if (thread.id === viewState.activeThreadId) {
        viewState.activeThreadId = '';
        viewState.messages = [];
        persistActiveThreadId();
        if (viewState.threads.length) await openThread(viewState.threads[0].id, true);
      }
      render();
      window.StudioUI.toast('Chat deleted.', 'info');
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not delete chat.', 'error');
    }
  }

  function queueSettingsSave(patch) {
    var thread = activeThread();
    if (!thread) return;
    Object.assign(thread, {
      model_id: patch.model_id != null ? patch.model_id : thread.model_id,
      settings: Object.assign({}, thread.settings || {}, patch.settings || {})
    });
    clearTimeout(viewState.settingsTimer);
    viewState.settingsTimer = setTimeout(async function () {
      try {
        var updated = await window.StudioDB.saveAiThread(thread.id, {
          model_id: String(thread.model_id || 'openrouter/auto').slice(0, 200),
          settings: thread.settings
        });
        viewState.threads = viewState.threads.map(function (t) { return t.id === updated.id ? updated : t; });
      } catch (err) {
        window.StudioUI.toast((err && err.message) || 'Could not save thread settings.', 'error');
      }
    }, 350);
  }

  async function saveMessageToScratchpad(role, text) {
    var st = window.StudioState;
    if (!text || !text.trim()) return window.StudioUI.toast('No message text to save.', 'warn');
    if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
    var title = await window.StudioUI.prompt({
      title: 'Save to Scratchpad',
      label: 'Scratchpad title',
      defaultValue: role === 'assistant' ? 'AI Response' : 'AI Input',
      confirmLabel: 'Save scratchpad'
    });
    if (!title || !title.trim()) return;
    try {
      await window.StudioDB.saveContextBlock(null, {
        story_id: viewState.storyId,
        block_type: 'scratchpad',
        title: title.trim(),
        content: window.StudioWriterWorkbench.plainToHtml(text),
        sort_order: 0
      });
      window.StudioUI.toast('Saved to Context Scratchpads.', 'success');
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not save scratchpad.', 'error');
    }
  }

  async function autoTitleThread(thread, text) {
    if (!thread || String(thread.title || '').toLowerCase() !== 'new chat') return;
    var nextTitle = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 72) || 'New chat';
    try {
      var updated = await window.StudioDB.saveAiThread(thread.id, { title: nextTitle });
      viewState.threads = viewState.threads.map(function (t) { return t.id === updated.id ? updated : t; });
    } catch (_) {}
  }

  async function sendPrompt(promptText) {
    var st = window.StudioState;
    var thread = activeThread();
    var text = String(promptText || '').trim();
    if (!thread || !text) return;
    if (st.aiStreaming) return;
    if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');

    var userSeq = viewState.nextSequence++;
    try {
      var savedUser = await window.StudioDB.insertAiMessage({
        thread_id: thread.id,
        role: 'user',
        content: text,
        sequence: userSeq,
        model_id: null,
        metadata: {}
      });
      viewState.messages.push(savedUser);
      await autoTitleThread(thread, text);
    } catch (err) {
      return window.StudioUI.toast((err && err.message) || 'Could not save prompt.', 'error');
    }

    var controller = new AbortController();
    viewState.abortController = controller;
    st.aiStreaming = true;
    var assistantSeq = viewState.nextSequence++;
    var streamedText = '';
    var generationId = '';

    render();

    var providerMsgs = viewState.messages
      .filter(function (m) { return ['system', 'user', 'assistant'].includes(m.role) && m.content; })
      .map(function (m) { return { role: m.role, content: m.content }; });

    try {
      var result = await window.StudioDB.streamOpenRouterChat({
        model: thread.model_id || 'openrouter/auto',
        messages: providerMsgs,
        temperature: (thread.settings && thread.settings.temperature != null) ? thread.settings.temperature : 0.7,
        max_tokens: (thread.settings && thread.settings.max_tokens != null) ? thread.settings.max_tokens : 4096,
        signal: controller.signal,
        onOpen: function (info) {
          generationId = (info && info.generationId) || '';
        },
        onChunk: function (delta, fullText) {
          streamedText = fullText;
          if (viewState.streamBubbleEl) viewState.streamBubbleEl.textContent = streamedText;
        }
      });
      streamedText = (result && result.text) || streamedText;
      if (streamedText.trim()) {
        var savedAsst = await window.StudioDB.insertAiMessage({
          thread_id: thread.id,
          role: 'assistant',
          content: streamedText.trim(),
          sequence: assistantSeq,
          model_id: thread.model_id || null,
          metadata: { generation_id: generationId || null }
        });
        viewState.messages.push(savedAsst);
        window.StudioDB.saveAiThread(thread.id, {}).catch(function () {});
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        if (streamedText.trim()) {
          try {
            var stoppedMsg = await window.StudioDB.insertAiMessage({
              thread_id: thread.id,
              role: 'assistant',
              content: streamedText.trim(),
              sequence: assistantSeq,
              model_id: thread.model_id || null,
              metadata: { stopped: true, generation_id: generationId || null }
            });
            viewState.messages.push(stoppedMsg);
          } catch (_) {}
        }
        window.StudioUI.toast('Response stopped.', 'info');
      } else {
        window.StudioUI.toast((err && err.message) || 'Writer AI request failed.', 'error');
      }
    } finally {
      if (viewState.abortController === controller) viewState.abortController = null;
      st.aiStreaming = false;
      viewState.streamBubbleEl = null;
      render();
    }
  }

  function tryMountDeepChat(hostEl, thread) {
    if (!window.customElements || !window.customElements.get('deep-chat')) return false;
    var st = window.StudioState;
    var chat = document.createElement('deep-chat');
    chat.history = viewState.messages.map(function (m) {
      return { role: m.role === 'assistant' ? 'ai' : m.role, text: m.content };
    });
    chat.style.backgroundColor = '#101014';
    chat.chatStyle = {
      width: '100%',
      height: 'calc(100dvh - 180px)',
      border: '1px solid rgba(246,241,232,0.08)',
      borderRadius: '14px',
      backgroundColor: '#101014',
      fontFamily: 'Manrope, system-ui, sans-serif'
    };
    chat.inputAreaStyle = {
      backgroundColor: '#101014',
      borderTop: '1px solid rgba(246,241,232,0.06)',
      padding: '10px 14px'
    };
    chat.auxiliaryStyle = [
      '#text-input-container { background-color: #1b1b21 !important; border: 1px solid rgba(255,255,255,0.12) !important; border-radius: 10px !important; box-shadow: none !important; transition: border-color 140ms ease; }',
      '#text-input-container:focus-within { border-color: rgba(233,198,108,0.6) !important; }',
      '#text-input { color: #f6f1e8 !important; caret-color: #e9c66c !important; }',
      '#text-input::before { color: #9ca3af !important; }',
      '::-webkit-scrollbar { width: 8px; height: 8px; }',
      '::-webkit-scrollbar-track { background: transparent; }',
      '::-webkit-scrollbar-thumb { background: rgba(246,241,232,0.16); border-radius: 999px; }'
    ].join('\n');
    chat.messageStyles = {
      default: {
        shared: {
          bubble: {
            maxWidth: '86%',
            fontSize: '13.5px',
            lineHeight: '1.6',
            borderRadius: '12px'
          }
        },
        user: {
          bubble: {
            backgroundColor: '#212128',
            color: '#f6f1e8',
            border: '1px solid rgba(255,255,255,0.08)'
          }
        },
        ai: {
          bubble: {
            backgroundColor: '#18181d',
            color: '#d5d0c7',
            border: '1px solid rgba(246,241,232,0.075)'
          }
        }
      }
    };
    chat.textInput = {
      styles: {
        container: {
          width: '100%',
          backgroundColor: '#1b1b21',
          color: '#f6f1e8',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: '10px',
          boxShadow: 'none'
        },
        text: {
          color: '#f6f1e8',
          fontFamily: 'Manrope, system-ui, sans-serif',
          fontSize: '13.5px',
          padding: '10px 44px 10px 14px'
        },
        focus: {
          border: '1px solid rgba(233,198,108,0.6)'
        }
      },
      placeholder: {
        text: 'Paste context or write a message… (context is never auto-injected)',
        style: { color: '#9ca3af' }
      }
    };
    chat.submitButtonStyles = {
      submit: {
        container: {
          default: {
            backgroundColor: '#e9c66c',
            borderRadius: '8px',
            marginRight: '6px',
            marginBottom: '6px',
            padding: '4px'
          },
          hover: { backgroundColor: '#f1d483' },
          click: { backgroundColor: '#d4a84f' }
        },
        svg: {
          styles: {
            default: {
              filter: 'brightness(0) saturate(100%)'
            }
          }
        }
      },
      stop: {
        container: {
          default: {
            backgroundColor: 'rgba(240,113,120,0.18)',
            border: '1px solid rgba(240,113,120,0.45)',
            borderRadius: '8px',
            marginRight: '6px',
            marginBottom: '6px'
          }
        }
      }
    };
    chat.onMessage = function (body) {
      var msg = body && body.message;
      if ((body && body.isHistory) || !msg || msg.role !== 'user' || !String(msg.text || '').trim()) return;
      var seq = viewState.nextSequence++;
      window.StudioDB.insertAiMessage({
        thread_id: thread.id,
        role: 'user',
        content: msg.text.trim(),
        sequence: seq,
        model_id: null,
        metadata: {}
      }).then(function (saved) {
        viewState.messages.push(saved);
        autoTitleThread(thread, msg.text.trim());
      }).catch(function () {});
    };
    chat.connect = {
      stream: true,
      handler: function (body, signals) {
        var controller = new AbortController();
        viewState.abortController = controller;
        st.aiStreaming = true;
        signals.stopClicked.listener = function () { controller.abort(); };
        var assistantSeq = viewState.nextSequence++;
        var fullText = '';
        var genId = '';
        var messages = (Array.isArray(body && body.messages) ? body.messages : []).map(function (m) {
          return { role: m.role === 'ai' ? 'assistant' : m.role, content: String(m.text || '').trim() };
        }).filter(function (m) { return ['system', 'user', 'assistant'].includes(m.role) && m.content; });

        window.StudioDB.streamOpenRouterChat({
          model: thread.model_id || 'openrouter/auto',
          messages: messages,
          temperature: (thread.settings && thread.settings.temperature != null) ? thread.settings.temperature : 0.7,
          max_tokens: (thread.settings && thread.settings.max_tokens != null) ? thread.settings.max_tokens : 4096,
          signal: controller.signal,
          onOpen: function (info) { genId = (info && info.generationId) || ''; signals.onOpen(); },
          onChunk: function (delta, txt) { fullText = txt; signals.onResponse({ text: delta }); }
        }).then(function () {
          if (fullText.trim()) {
            return window.StudioDB.insertAiMessage({
              thread_id: thread.id,
              role: 'assistant',
              content: fullText.trim(),
              sequence: assistantSeq,
              model_id: thread.model_id || null,
              metadata: { generation_id: genId || null }
            }).then(function (saved) { viewState.messages.push(saved); });
          }
        }).catch(function (err) {
          if (err && err.name !== 'AbortError') signals.onResponse({ error: err.message || 'Stream failed.' });
        }).finally(function () {
          signals.onClose();
          st.aiStreaming = false;
          if (viewState.abortController === controller) viewState.abortController = null;
        });
      }
    };
    hostEl.appendChild(chat);
    viewState.chatElement = chat;
    return true;
  }

  function render() {
    var root = viewState.root;
    if (!root) return;
    clearDetachers();
    viewState.chatElement = null;
    viewState.streamBubbleEl = null;
    root.innerHTML = '';

    var st = window.StudioState;
    var story = st.getActiveStory();
    var thread = activeThread();

    // Model & params popover
    var modelTrigger = h('button', { type: 'button', className: 'btn ghost sm popover-trigger', disabled: !thread },
      (thread && thread.model_id) || 'openrouter/auto',
      h('span', { html: svg('chevronDown', 12) })
    );
    var modelMenu = h('div', { className: 'studio-popover', hidden: true, style: { width: '320px', padding: '12px', gap: '10px' } });
    if (thread) {
      var modelList = h('datalist', { id: 'studio-ai-model-options' },
        viewState.models.map(function (m) { return h('option', { value: m.id }, m.name); })
      );
      var modelInput = h('input', {
        type: 'text',
        className: 'studio-input',
        list: 'studio-ai-model-options',
        value: thread.model_id || 'openrouter/auto',
        onChange: function (ev) { queueSettingsSave({ model_id: ev.target.value.trim() || 'openrouter/auto' }); modelTrigger.firstChild.nodeValue = ev.target.value.trim() || 'openrouter/auto'; }
      });
      var tempInput = h('input', {
        type: 'number',
        step: '0.1',
        min: '0',
        max: '2',
        className: 'studio-input',
        value: String((thread.settings && thread.settings.temperature != null) ? thread.settings.temperature : 0.7),
        onChange: function (ev) { queueSettingsSave({ settings: { temperature: Math.max(0, Math.min(2, Number(ev.target.value) || 0.7)) } }); }
      });
      var maxTokInput = h('input', {
        type: 'number',
        step: '256',
        min: '256',
        max: '32768',
        className: 'studio-input',
        value: String((thread.settings && thread.settings.max_tokens != null) ? thread.settings.max_tokens : 4096),
        onChange: function (ev) { queueSettingsSave({ settings: { max_tokens: Math.max(256, Math.min(32768, Number(ev.target.value) || 4096)) } }); }
      });
      modelMenu.appendChild(h('label', { className: 'field-label' }, 'Model', modelInput, modelList));
      modelMenu.appendChild(h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' } },
        h('label', { className: 'field-label' }, 'Temperature', tempInput),
        h('label', { className: 'field-label' }, 'Max tokens', maxTokInput)
      ));
    }
    document.body.appendChild(modelMenu);
    var detachModel = window.StudioUI.attachPopover(modelTrigger, modelMenu, { floating: true, align: 'right' });
    viewState.detachFns.push(function () { detachModel(); modelMenu.remove(); });

    var lastAssistant = viewState.messages.slice().reverse().find(function (m) { return m.role === 'assistant' && m.content; });
    var header = h('header', { className: 'studio-header' },
      h('div', { className: 'studio-heading' },
        h('h1', null, 'AI Chat'),
        h('span', { className: 'header-meta-inline' }, thread ? (thread.title || 'New chat') : (story ? story.title : 'No story selected'))
      ),
      h('div', { className: 'studio-actions' },
        modelTrigger,
        lastAssistant ? h('button', {
          type: 'button',
          className: 'btn ghost sm',
          onClick: async function () {
            var ok = await window.StudioUI.copyToClipboard(lastAssistant.content);
            window.StudioUI.toast(ok ? 'Copied latest response.' : 'Clipboard access denied.', ok ? 'success' : 'error');
          }
        }, h('span', { html: svg('copy', 13) }), 'Copy') : null,
        lastAssistant ? h('button', {
          type: 'button',
          className: 'btn ghost sm',
          onClick: function () { saveMessageToScratchpad('assistant', lastAssistant.content); }
        }, 'Save to Scratchpad') : null,
        h('button', { type: 'button', className: 'btn story sm', onClick: createThread }, h('span', { html: svg('plus', 13) }), 'New chat')
      )
    );
    root.appendChild(header);

    if (!story) {
      root.appendChild(h('div', { className: 'ws-pad' }, h('div', { className: 'studio-empty' }, 'Choose a story before starting an AI chat.')));
      return;
    }

    // Left Thread List (270px)
    var searchInput = h('input', {
      type: 'search',
      className: 'studio-input',
      placeholder: 'Filter chats…',
      value: viewState.search,
      style: { minHeight: '34px', fontSize: '12.5px' },
      onInput: function (ev) { viewState.search = ev.target.value; renderThreadList(); }
    });
    var threadList = h('div', { className: 'thread-list' });
    function renderThreadList() {
      threadList.innerHTML = '';
      var q = viewState.search.trim().toLowerCase();
      var rows = viewState.threads.filter(function (t) {
        return !q || String(t.title || '').toLowerCase().includes(q) || String(t.model_id || '').toLowerCase().includes(q);
      });
      if (!rows.length) {
        threadList.appendChild(h('p', { className: 'studio-muted', style: { padding: '12px 6px', fontSize: '12px' } }, viewState.threads.length ? 'No matching chats.' : 'No chats yet.'));
        return;
      }
      rows.forEach(function (t) {
        threadList.appendChild(h('div', { style: { display: 'flex', alignItems: 'center', gap: '2px' } },
          h('button', {
            type: 'button',
            className: 'thread-row' + (t.id === viewState.activeThreadId ? ' is-active' : ''),
            onClick: function () { openThread(t.id); }
          },
            h('span', { style: { fontWeight: '600', fontSize: '12.5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' } }, t.title || 'New chat'),
            h('span', { className: 'thread-row-sub' }, t.model_id || 'openrouter/auto')
          ),
          h('button', { type: 'button', className: 'icon-btn', title: 'Rename chat', html: svg('editor', 12), onClick: function (ev) { ev.stopPropagation(); renameThread(t); } }),
          h('button', { type: 'button', className: 'icon-btn danger', title: 'Delete chat', html: svg('trash', 12), onClick: function (ev) { ev.stopPropagation(); deleteThread(t); } })
        ));
      });
    }
    renderThreadList();

    var leftPane = h('aside', { className: 'pane-left', 'aria-label': 'AI chat threads' }, searchInput, threadList);

    // Right Pane (Deep Chat or graceful Obsidian composer fallback)
    var rightCol = h('div', { className: 'centered-stage-col' });
    if (viewState.error) {
      rightCol.appendChild(h('div', { className: 'studio-empty' }, viewState.error));
    } else if (viewState.loading) {
      rightCol.appendChild(h('div', { className: 'studio-empty' }, 'Loading AI chats…'));
    } else if (!thread) {
      rightCol.appendChild(h('div', { className: 'studio-empty' }, 'No active chat. Click New chat to start a manual conversation. Context is never inserted automatically.'));
    } else {
      var deepHost = h('div', { style: { width: '100%', flex: '1', display: 'flex', flexDirection: 'column', gap: '12px' } });
      if (!tryMountDeepChat(deepHost, thread)) {
        // Graceful fallback streaming composer using exact studio-writer.css classes
        var stream = h('div', { className: 'chat-stream' });
        if (!viewState.messages.length && !st.aiStreaming) {
          stream.appendChild(h('div', { className: 'studio-empty' }, 'Paste context or write a message below. Context is never injected automatically.'));
        }
        viewState.messages.forEach(function (msg) {
          stream.appendChild(h('div', { className: 'chat-bubble', dataset: { role: msg.role } },
            h('div', { className: 'chat-bubble-head' },
              h('span', null, msg.role === 'user' ? 'You' : (msg.model_id || 'Assistant')),
              h('div', { style: { display: 'flex', gap: '4px' } },
                h('button', { type: 'button', className: 'icon-btn', title: 'Copy', html: svg('copy', 12), onClick: function () { window.StudioUI.copyToClipboard(msg.content); window.StudioUI.toast('Message copied.', 'success'); } }),
                h('button', { type: 'button', className: 'icon-btn', title: 'Save to Scratchpad', html: svg('note', 12), onClick: function () { saveMessageToScratchpad(msg.role, msg.content); } })
              )
            ),
            h('div', { className: 'chat-bubble-text' }, msg.content)
          ));
        });
        if (st.aiStreaming) {
          var liveText = h('div', { className: 'chat-bubble-text' }, 'Streaming…');
          viewState.streamBubbleEl = liveText;
          stream.appendChild(h('div', { className: 'chat-bubble', dataset: { role: 'assistant' } },
            h('div', { className: 'chat-bubble-head' }, h('span', null, thread.model_id || 'Assistant'), h('span', { className: 'save-pill', dataset: { state: 'saving' } }, 'Streaming')),
            liveText
          ));
        }
        var inputArea = h('textarea', {
          className: 'studio-textarea',
          rows: 3,
          placeholder: 'Paste context or write a message… (Cmd/Ctrl+Enter to send)'
        });
        inputArea.addEventListener('keydown', function (ev) {
          if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') {
            ev.preventDefault();
            sendPrompt(inputArea.value);
          }
        });
        var composer = h('div', { className: 'chat-composer' },
          inputArea,
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
            h('span', { className: 'studio-muted', style: { fontSize: '11.5px' } }, 'Context is never injected automatically.'),
            st.aiStreaming
              ? h('button', { type: 'button', className: 'btn danger-ghost sm', onClick: function () { stopStream(); render(); } }, h('span', { html: svg('stop', 12) }), 'Stop')
              : h('button', { type: 'button', className: 'btn story sm', onClick: function () { sendPrompt(inputArea.value); } }, h('span', { html: svg('send', 12) }), 'Send')
          )
        );
        deepHost.appendChild(stream);
        deepHost.appendChild(composer);
      }
      rightCol.appendChild(deepHost);
    }

    root.appendChild(h('div', { className: 'two-pane-shell narrow-left' }, leftPane, h('section', { className: 'pane-right' }, rightCol)));
  }

  async function mount(container) {
    viewState.root = container;
    var st = window.StudioState;
    if (!st.activeStoryId && st.stories.length) st.activeStoryId = st.stories[0].id;
    viewState.loading = true;
    render();
    var modelsPromise = window.StudioWriterWorkbench.loadOpenRouterModels(false);
    await loadStory(st.activeStoryId);
    viewState.models = await modelsPromise;
    render();
  }

  function unmount() {
    stopStream();
    clearTimeout(viewState.settingsTimer);
    clearDetachers();
    viewState.chatElement = null;
    viewState.root = null;
  }

  window.StudioRouter.registerView('writer/ai', {
    mount: mount,
    unmount: unmount
  });
}());
