/** Sample wishes shown when the backend is not connected (demo mode). */
const w = (id, nickname, originalLang, original, zh, en, th, ornamentType, daysAgo) => ({
  _id: 'demo-' + id,
  nickname,
  originalLang,
  content: { original, zh, en, th },
  ornamentType,
  createdAt: new Date(Date.now() - daysAgo * 864e5).toISOString(),
});

export const DEMO_WISHES = [
  w(1, 'Ming', 'zh', '祝大家圣诞快乐，万事胜意！', '祝大家圣诞快乐，万事胜意！', 'Merry Christmas to everyone, may all go well!', 'สุขสันต์วันคริสต์มาสทุกคน ขอให้สมหวังทุกประการ!', 'gold_bell', 0.1),
  w(2, 'Emma', 'en', 'May your days be merry and bright! 🎄', '愿你的每一天都快乐而明亮！🎄', 'May your days be merry and bright! 🎄', 'ขอให้ทุกวันของคุณสดใสและมีความสุข! 🎄', 'red_ball', 0.3),
  w(3, 'น้องฟ้า', 'th', 'ขอให้ปีหน้าสุขภาพแข็งแรง มีความสุขมาก ๆ นะ', '愿你明年身体健康，非常幸福！', 'Wishing you good health and lots of happiness next year!', 'ขอให้ปีหน้าสุขภาพแข็งแรง มีความสุขมาก ๆ นะ', 'glowing_star', 0.6),
  w(4, '小雪', 'zh', '希望明年和家人一起去看雪 ❄️', '希望明年和家人一起去看雪 ❄️', 'I hope to go see the snow with my family next year ❄️', 'หวังว่าปีหน้าจะได้ไปดูหิมะกับครอบครัว ❄️', 'snowflake', 1),
  w(5, 'Jack', 'en', 'Cookies for Santa, wishes for everyone!', '给圣诞老人的饼干，给每个人的祝福！', 'Cookies for Santa, wishes for everyone!', 'คุกกี้สำหรับซานต้า คำอวยพรสำหรับทุกคน!', 'gingerbread', 1.4),
  w(6, 'Somchai', 'th', 'เมอร์รี่คริสต์มาส ขอให้ทุกคนโชคดี', '圣诞快乐，祝每个人好运！', 'Merry Christmas, good luck to everyone!', 'เมอร์รี่คริสต์มาส ขอให้ทุกคนโชคดี', 'candy_cane', 2),
  w(7, '阿杰', 'zh', '新的一年，代码零 bug，头发不掉光！', '新的一年，代码零 bug，头发不掉光！', 'In the new year: zero bugs in my code and keep all my hair!', 'ปีใหม่นี้ ขอให้โค้ดไม่มีบั๊ก และผมไม่ร่วง!', 'red_ball', 2.5),
  w(8, 'Lily', 'en', 'Peace, love and hot chocolate ☕', '和平、爱与热可可 ☕', 'Peace, love and hot chocolate ☕', 'สันติภาพ ความรัก และช็อกโกแลตร้อน ☕', 'gold_bell', 3),
  w(9, 'Nok', 'th', 'ขอให้ความฝันของทุกคนเป็นจริง', '愿每个人的梦想都成真', "May everyone's dreams come true", 'ขอให้ความฝันของทุกคนเป็นจริง', 'glowing_star', 3.5),
  w(10, '橙子', 'zh', '愿世界和平，猫猫狗狗都有家 🐱🐶', '愿世界和平，猫猫狗狗都有家 🐱🐶', 'World peace, and a home for every cat and dog 🐱🐶', 'ขอให้โลกสงบสุข น้องหมาน้องแมวทุกตัวมีบ้าน 🐱🐶', 'snowflake', 4),
  w(11, 'Noah', 'en', 'Grateful for every friend I met this year.', '感谢今年遇到的每一位朋友。', 'Grateful for every friend I met this year.', 'ขอบคุณเพื่อนทุกคนที่ได้พบในปีนี้', 'candy_cane', 5),
  w(12, 'แพรว', 'th', 'สุขสันต์วันคริสต์มาส รักทุกคนนะ', '圣诞快乐，爱你们每一个人！', 'Merry Christmas, love you all!', 'สุขสันต์วันคริสต์มาส รักทุกคนนะ', 'gingerbread', 6),
];
