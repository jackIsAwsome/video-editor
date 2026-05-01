// ── Chat Sidebar ─────────────────────────────────────

const DEEPSEEK_API_URL = 'https://api.deepseek.com/chat/completions';
const DEEPSEEK_MODEL = 'deepseek-chat';

let chatHistory = [];

function getApiKey() {
  return localStorage.getItem('deepseek_api_key') || '';
}

function setApiKey(key) {
  localStorage.setItem('deepseek_api_key', key.trim());
}

function getTime() {
  const now = new Date();
  return now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
}

function sendChat() {
  const input = document.getElementById('chat-input');
  const msg = input.value.trim();
  if (!msg) return;
  addChatMsg('user', msg);
  chatHistory.push({ role: 'user', content: msg });
  input.value = '';

  const apiKey = getApiKey();
  if (apiKey) {
    callDeepSeek(apiKey);
  } else {
    // Fallback to simulated responses
    setTimeout(() => {
      const responses = [
        '这是一个好主意！你可以尝试添加"模糊"+"亮度"的组合来营造梦幻效果。',
        '建议从视频源节点开始，依次连接特效节点，最后连接到输出节点。',
        '试试调整饱和度参数，让画面色彩更鲜艳。',
        '色相旋转可以创造出非常有趣的颜色偏移效果。',
        '如果你想要复古风格，可以尝试"怀旧"+"对比度"的组合。',
        '模糊效果配合亮度调整可以做出很好的背景虚化。',
        '节点式编辑的优势在于可以灵活组合各种特效，试试不同的排列顺序。',
        '电影颗粒+扫描线可以模拟老式CRT显示器的效果。',
        '色差效果配合故障(Glitch)可以营造数字信号损坏的视觉风格。',
        '暗角效果可以让画面焦点更集中，适合人像或特写镜头。',
      ];
      const reply = responses[Math.floor(Math.random() * responses.length)];
      chatHistory.push({ role: 'assistant', content: reply });
      addChatMsg('ai', reply);
    }, 600 + Math.random() * 800);
  }
}

async function callDeepSeek(apiKey) {
  const typingEl = addChatMsg('ai', '思考中...');

  const systemPrompt = {
    role: 'system',
    content: '你是一个视频特效编辑器的AI助手。你可以帮助用户了解各种视频特效（如模糊、亮度、对比度、饱和度、色相旋转、怀旧、灰度、不透明度、反相、暗角、像素化、锐化、水平翻转、颗粒、色差、故障、扫描线、RGB噪点等），建议特效组合，解释参数含义。请用中文回复，保持回复简洁有帮助。'
  };

  const messages = [systemPrompt, ...chatHistory.slice(-10)];

  try {
    const resp = await fetch(DEEPSEEK_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey
      },
      body: JSON.stringify({
        model: DEEPSEEK_MODEL,
        messages: messages,
        stream: false
      })
    });

    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error?.message || 'API请求失败: HTTP ' + resp.status);
    }

    const data = await resp.json();
    const reply = data.choices[0].message.content;

    typingEl.innerHTML = reply + '<br><span class="time">' + getTime() + '</span>';
    chatHistory.push({ role: 'assistant', content: reply });
  } catch (e) {
    typingEl.innerHTML = '❌ ' + e.message + '<br><span class="time">' + getTime() + '</span>';
  }
}

function addChatMsg(role, text) {
  const container = document.getElementById('chat-messages');
  const el = document.createElement('div');
  el.className = 'chat-msg ' + role;
  el.innerHTML = text + '<br><span class="time">' + getTime() + '</span>';
  container.appendChild(el);
  container.scrollTop = container.scrollHeight;
  return el;
}

// ── Settings ─────────────────────────────────────

function toggleSettings() {
  const panel = document.getElementById('settings-panel');
  panel.classList.toggle('show');
  if (panel.classList.contains('show')) {
    document.getElementById('api-key-input').value = getApiKey();
  }
}

function saveSettings() {
  const key = document.getElementById('api-key-input').value.trim();
  setApiKey(key);
  toggleSettings();
  if (key) {
    chatHistory = [];
    addChatMsg('ai', '✅ API Key 已保存，现在可以使用 DeepSeek 大模型进行真实对话了。');
  } else {
    addChatMsg('ai', 'API Key 已清除，将使用模拟回复。');
  }
}
