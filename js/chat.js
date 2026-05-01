// ── Chat Sidebar ─────────────────────────────────────

function sendChat() {
  const input = document.getElementById('chat-input');
  const msg = input.value.trim();
  if (!msg) return;
  addChatMsg('user', msg);
  input.value = '';

  // Simulate AI response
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
    addChatMsg('ai', responses[Math.floor(Math.random() * responses.length)]);
  }, 600 + Math.random() * 800);
}

function addChatMsg(role, text) {
  const container = document.getElementById('chat-messages');
  const el = document.createElement('div');
  el.className = 'chat-msg ' + role;
  const now = new Date();
  const time = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
  el.innerHTML = text + '<br><span class="time">' + time + '</span>';
  container.appendChild(el);
  container.scrollTop = container.scrollHeight;
}
