/** Sample wishes shown when the backend is not connected (demo mode). Every wish is a polaroid. */
const w = (id, nickname, originalLang, original, zh, en, th, ornamentType, daysAgo, photo) => ({
  _id: 'demo-' + id,
  nickname,
  originalLang,
  content: { original, zh, en, th },
  ornamentType,
  photo: { src: photo.startsWith('preset-') ? `/presets/${photo}.webp` : `/demo/${photo}.webp` },
  frame: ['gold', 'red', 'gold', 'black'][id % 4], // a mix of frame colours
  createdAt: new Date(Date.now() - daysAgo * 864e5).toISOString(),
});
/** Polaroid wish (photo + caption) */
const p = (id, nickname, photo, zh, en, th, daysAgo) => w(id, nickname, 'zh', zh, zh, en, th, 'polaroid', daysAgo, photo);

export const DEMO_WISHES = [
  p(13, '小雪', 'winter-street', '那晚街灯早早亮了。我们踩着新雪往前走，谁也没有催着回家。', 'The street lights came on early that night. We walked on through the fresh snow and nobody hurried home.', 'คืนนั้นไฟถนนสว่างเร็ว เราเดินย่ำหิมะใหม่ไปเรื่อย ๆ ไม่มีใครรีบกลับบ้าน', 0.05),
  p(14, 'Ming', 'tree-lights', '灯串绕到最后一圈时，才发现每个人都在等同一颗星亮起来。', 'On the last loop of lights we realised everyone was waiting for the same star to light up.', 'ตอนพันไฟรอบสุดท้าย ถึงได้รู้ว่าทุกคนรอดาวดวงเดียวกันสว่างขึ้น', 0.2),
  p(15, 'Emma', 'hot-chocolate', '玻璃起雾，杯子烫手。窗外越冷，越舍不得离开这张小桌。', 'Fogged glass, a cup too hot to hold. The colder it got outside, the less we wanted to leave this little table.', 'กระจกเป็นฝ้า แก้วร้อนจนจับไม่ได้ ข้างนอกยิ่งหนาว ยิ่งไม่อยากลุกจากโต๊ะตัวเล็กนี้', 0.8),
  p(16, '阿杰', 'snow-cabin', '一路上只有雪落的声音。直到远远看见窗里的一点暖光。', 'All the way there was only the sound of falling snow, until we saw a small warm light in a window far away.', 'ตลอดทางมีแต่เสียงหิมะตก จนกระทั่งเห็นแสงอุ่น ๆ จากหน้าต่างอยู่ไกล ๆ', 1.6),
  p(17, 'Nok', 'warm-window', '那扇橱窗我们经过了很多次，冬夜里才第一次停下来看。', 'We had walked past that shop window many times; only on a winter night did we finally stop to look.', 'เราเดินผ่านหน้าร้านนั้นหลายครั้ง แต่เพิ่งได้หยุดมองครั้งแรกในคืนฤดูหนาว', 2.2),
  p(18, '橙子', 'christmas-gifts', '蝴蝶结有些歪，纸上留着折痕。拆开之前，先猜猜是谁包的。', 'The bow is a little crooked and the paper still has creases. Before you open it, guess who wrapped it.', 'โบว์เบี้ยวนิดหน่อย กระดาษยังมีรอยพับ ก่อนแกะ ลองทายดูสิว่าใครห่อ', 3.2),
  w(1, 'Ming', 'zh', '祝大家圣诞快乐，万事胜意！', '祝大家圣诞快乐，万事胜意！', 'Merry Christmas to everyone, may all go well!', 'สุขสันต์วันคริสต์มาสทุกคน ขอให้สมหวังทุกประการ!', 'polaroid', 0.1, 'preset-06'),
  w(2, 'Emma', 'en', 'May your days be merry and bright! 🎄', '愿你的每一天都快乐而明亮！🎄', 'May your days be merry and bright! 🎄', 'ขอให้ทุกวันของคุณสดใสและมีความสุข! 🎄', 'polaroid', 0.3, 'preset-11'),
  w(3, 'น้องฟ้า', 'th', 'ขอให้ปีหน้าสุขภาพแข็งแรง มีความสุขมาก ๆ นะ', '愿你明年身体健康，非常幸福！', 'Wishing you good health and lots of happiness next year!', 'ขอให้ปีหน้าสุขภาพแข็งแรง มีความสุขมาก ๆ นะ', 'polaroid', 0.6, 'preset-16'),
  w(4, '小雪', 'zh', '希望明年和家人一起去看雪 ❄️', '希望明年和家人一起去看雪 ❄️', 'I hope to go see the snow with my family next year ❄️', 'หวังว่าปีหน้าจะได้ไปดูหิมะกับครอบครัว ❄️', 'polaroid', 1, 'preset-03'),
  w(5, 'Jack', 'en', 'Cookies for Santa, wishes for everyone!', '给圣诞老人的饼干，给每个人的祝福！', 'Cookies for Santa, wishes for everyone!', 'คุกกี้สำหรับซานต้า คำอวยพรสำหรับทุกคน!', 'polaroid', 1.4, 'preset-08'),
  w(6, 'Somchai', 'th', 'เมอร์รี่คริสต์มาส ขอให้ทุกคนโชคดี', '圣诞快乐，祝每个人好运！', 'Merry Christmas, good luck to everyone!', 'เมอร์รี่คริสต์มาส ขอให้ทุกคนโชคดี', 'polaroid', 2, 'preset-13'),
  w(7, '阿杰', 'zh', '新的一年，代码零 bug，头发不掉光！', '新的一年，代码零 bug，头发不掉光！', 'In the new year: zero bugs in my code and keep all my hair!', 'ปีใหม่นี้ ขอให้โค้ดไม่มีบั๊ก และผมไม่ร่วง!', 'polaroid', 2.5, 'preset-18'),
  w(8, 'Lily', 'en', 'Peace, love and hot chocolate ☕', '和平、爱与热可可 ☕', 'Peace, love and hot chocolate ☕', 'สันติภาพ ความรัก และช็อกโกแลตร้อน ☕', 'polaroid', 3, 'preset-05'),
  w(9, 'Nok', 'th', 'ขอให้ความฝันของทุกคนเป็นจริง', '愿每个人的梦想都成真', "May everyone's dreams come true", 'ขอให้ความฝันของทุกคนเป็นจริง', 'polaroid', 3.5, 'preset-10'),
  w(10, '橙子', 'zh', '愿世界和平，猫猫狗狗都有家 🐱🐶', '愿世界和平，猫猫狗狗都有家 🐱🐶', 'World peace, and a home for every cat and dog 🐱🐶', 'ขอให้โลกสงบสุข น้องหมาน้องแมวทุกตัวมีบ้าน 🐱🐶', 'polaroid', 4, 'preset-15'),
  w(11, 'Noah', 'en', 'Grateful for every friend I met this year.', '感谢今年遇到的每一位朋友。', 'Grateful for every friend I met this year.', 'ขอบคุณเพื่อนทุกคนที่ได้พบในปีนี้', 'polaroid', 5, 'preset-02'),
  w(12, 'แพรว', 'th', 'สุขสันต์วันคริสต์มาส รักทุกคนนะ', '圣诞快乐，爱你们每一个人！', 'Merry Christmas, love you all!', 'สุขสันต์วันคริสต์มาส รักทุกคนนะ', 'polaroid', 6, 'preset-07'),
];
