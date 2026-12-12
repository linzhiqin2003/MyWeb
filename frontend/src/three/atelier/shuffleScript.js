// The selected spread is the only input. Even free-form questions stay off screen.
const lines = {
  single_card: ['灯芯剪短些。', '今夜只留一扇窗。', '挑一张，看看窗外。'],
  yes_no: ['听，钟敲过了。', '一边是去，一边是留。', '哪边的余音长些？'],
  three_card: ['河上起雾了。', '旧渡口，新船灯。', '第三盏，留给下游。'],
  situation_action_outcome: ['鞋底还沾着泥。', '我替你照一照脚下。', '落脚的地方，你来挑。'],
  cross: ['把灯搁在路口。', '横着的风，纵着的路。', '咱们从交处看起。'],
  decision: ['两封信，摊开吧。', '各有各的邮戳。', '你先拆哪一封？'],
  relationship: ['对面也摆只杯子。', '各自斟到半盏。', '中间，留一句真话。'],
  horseshoe: ['听见蹄声了吗？', '山路在这里拐弯。', '七枚蹄印，还温着。'],
  shadow: ['灯挪近一点。', '影子就坐在你身旁。', '今晚，请它先说。'],
  elemental: ['风把火吹偏了。', '水沿杯壁，滴进土里。', '四位客人，都到了。'],
  year_ahead: ['翻到空白那页。', '春分，秋分，两道折痕。', '从哪一季读起呢？'],
  celtic_cross: ['线团交给我。', '压住线头，挑开活结。', '十根线，慢慢认。'],
}

export function shuffleLine(spread, beat) {
  const key = spread?.name
  const script = Object.hasOwn(lines, key) ? lines[key] : lines.three_card
  return script[['consecrate', 'split', 'orbit'].indexOf(beat)] || ''
}
