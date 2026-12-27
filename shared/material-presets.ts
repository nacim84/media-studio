import type { MaterialCategory, MaterialPreset } from './types.ts';

export function materialPresetName(preset: MaterialPreset, chinese: boolean): string {
  return chinese || preset.source !== 'official' ? preset.name : preset.nameEn;
}

export const MATERIAL_CATEGORY_TABS: Array<{
  id: MaterialCategory;
  label: string;
  labelEn: string;
}> = [
  { id: 'character', label: '角色', labelEn: 'Characters' },
  { id: 'style', label: '风格', labelEn: 'Styles' },
  { id: 'palette', label: '配色', labelEn: 'Palettes' },
  { id: 'composition', label: '构图', labelEn: 'Composition' },
  { id: 'rhythm', label: '节奏', labelEn: 'Rhythm' },
  { id: 'camera', label: '相机', labelEn: 'Camera' },
];

export const OFFICIAL_MATERIAL_PRESETS: MaterialPreset[] = [
  // ======================== 角色 (Character) ========================
  {
    id: 'char-linye-detective',
    category: 'character',
    name: '林夜 · 赛博雨夜侦探',
    nameEn: 'Lin Ye · Neon Detective',
    description: 'A hardened detective with a black trench coat, rain-soaked hair, and a scar above his right brow.',
    promptSnippet:
      'Chinese young man in his late 20s, sharp jawline, subtle scar above right eyebrow, damp black hair, dark tailored trench coat with glowing cyan collar trim, brooding expression',
    tags: ['短剧男主', '赛博', '悬疑'],
    tagsEn: ['Drama lead', 'Cyberpunk', 'Mystery'],
    source: 'official',
    aspectHint: '9:16',
    characterSheet: {
      appearance: '27岁东亚男性，轮廓锋利，湿润黑发，右眉骨细疤',
      wardrobe: '深黑色长风衣，内搭炭灰高领针织，领口微带冷蓝光条',
      voiceStyle: '低沉克制男声，语速偏慢带磁性',
    },
  },
  {
    id: 'char-suwan-hacker',
    category: 'character',
    name: '苏晚 · 霓虹黑客少女',
    nameEn: 'Su Wan · Neon Hacker',
    description: 'A cool-headed sci-fi lead with a silver bob and a translucent techwear rain jacket.',
    promptSnippet:
      'East Asian young woman, sleek silver-ash bob hair, translucent techwear rain jacket over black crop top, luminous holographic visor glasses, calm determined gaze',
    tags: ['漫剧女主', '机能风', '科幻'],
    tagsEn: ['Animated drama', 'Techwear', 'Sci-fi'],
    source: 'official',
    aspectHint: '9:16',
    characterSheet: {
      appearance: '22岁东亚女性，银灰齐耳短发，目光锐利清冷',
      wardrobe: '半透明机能防雨外套，黑色战术内搭，全息目镜',
      voiceStyle: '清冽知性女声，节奏干脆',
    },
  },
  {
    id: 'char-shenqing-sword',
    category: 'character',
    name: '沈清 · 赛博长安剑客',
    nameEn: 'Shen Qing · Cyber ChangAn Swordsman',
    description: 'A cyberpunk swordsman with an embroidered Tang-style robe, a mechanical arm, and a bronze-lit blade.',
    promptSnippet:
      'Chinese martial hero in dark ink embroidered Tang-style robe with subtle gold circuit patterns, sleek obsidian cybernetic left forearm, holding a bronze-glowing jian sword',
    tags: ['国风赛博', '漫剧', '武侠'],
    tagsEn: ['Chinese cyberpunk', 'Animated drama', 'Martial arts'],
    source: 'official',
    aspectHint: '9:16',
    characterSheet: {
      appearance: '青年剑客，束高马尾，眉目英挺',
      wardrobe: '玄黑金纹唐制武服，左小臂精密墨金机械义体',
      voiceStyle: '沉稳侠气青年音',
    },
  },
  {
    id: 'char-ceo-ceo',
    category: 'character',
    name: '顾沉 · 都市高冷总裁',
    nameEn: 'Gu Chen · Urban Drama Lead',
    description: 'A commanding urban drama lead in a tailored charcoal suit and gold-rimmed glasses.',
    promptSnippet:
      'Handsome East Asian man in early 30s, tailored charcoal three-piece suit, thin gold-rimmed glasses, sleek swept-back dark hair, composed commanding aura',
    tags: ['都市情感', '反转短剧', '现代'],
    tagsEn: ['Urban romance', 'Plot twist', 'Contemporary'],
    source: 'official',
    aspectHint: '9:16',
    characterSheet: {
      appearance: '30岁都市男性，背头，金丝细框眼镜',
      wardrobe: '深炭灰定制西装，深酒红真丝领带',
      voiceStyle: '磁性沉稳低音',
    },
  },

  // ======================== 风格 (Style) ========================
  {
    id: 'style-cinematic-neon',
    category: 'style',
    name: '王家卫霓虹电影感',
    nameEn: 'Cinematic Neon Noir',
    description: 'Wet asphalt reflections, 35 mm film grain, and soft neon bokeh for a tense, atmospheric look.',
    promptSnippet:
      'cinematic live-action film still, 35mm anamorphic lens, wet asphalt reflections, atmospheric rain mist, subtle film grain, dramatic chiaroscuro lighting',
    tags: ['真人短剧', '电影感', '夜景'],
    tagsEn: ['Live action', 'Cinematic', 'Night scene'],
    source: 'official',
  },
  {
    id: 'style-guofeng-cyber-comic',
    category: 'style',
    name: '国风赛博漫剧',
    nameEn: 'Cyber Guofeng Motion Comic',
    description: 'Crisp ink linework, neon lanterns, and painterly cyberpunk lighting over fantasy architecture.',
    promptSnippet:
      'high-detail Chinese donghua / motion comic illustration, crisp ink linework, Tang dynasty architecture fused with glowing holographic lanterns, dramatic rim light, ultra detailed',
    tags: ['漫剧', '国风', '赛博'],
    tagsEn: ['Animated drama', 'Chinese style', 'Cyberpunk'],
    source: 'official',
  },
  {
    id: 'style-urban-glossy',
    category: 'style',
    name: '高定都市爽剧质感',
    nameEn: 'Glossy Urban Drama',
    description: 'Natural skin texture, soft lighting, and skyline views through floor-to-ceiling windows.',
    promptSnippet:
      'high-end modern urban TV drama photography, clean studio softbox key light, luxury penthouse glass backdrop, crisp focus, natural skin texture',
    tags: ['都市短剧', '写实', '竖屏'],
    tagsEn: ['Urban drama', 'Realism', 'Portrait'],
    source: 'official',
  },
  {
    id: 'style-korean-webtoon',
    category: 'style',
    name: '精品条漫厚涂',
    nameEn: 'Premium Webtoon Paint',
    description: 'Painterly cel shading with expressive eyes and luminous hair highlights, suited to romance or fantasy.',
    promptSnippet:
      'premium Korean/Chinese webtoon key art, luminous cel-shaded painterly finish, expressive eyes, flowing hair strands, dramatic bloom highlights',
    tags: ['漫剧', '二次元', '唯美'],
    tagsEn: ['Animated drama', 'Anime', 'Dreamlike'],
    source: 'official',
  },

  // ======================== 配色 (Palette) ========================
  {
    id: 'palette-teal-amber',
    category: 'palette',
    name: '青橙霓虹冷暖撞色',
    nameEn: 'Teal & Amber Neon',
    description: 'Cool teal rain against warm amber neon for dramatic contrast.',
    promptSnippet:
      'color palette of deep midnight teal, electric cyan, and warm amber-orange neon accents, high cinematic contrast',
    tags: ['冷暖撞色', '悬疑', '赛博'],
    tagsEn: ['Warm/cool contrast', 'Mystery', 'Cyberpunk'],
    source: 'official',
    swatchColors: ['#0b1d26', '#16c2d5', '#ff8c38', '#ffd29d'],
  },
  {
    id: 'palette-ink-crimson-gold',
    category: 'palette',
    name: '玄墨赤金',
    nameEn: 'Obsidian Crimson & Gold',
    description: 'Ink black, vermilion, and streaks of antique gold for a ceremonial look.',
    promptSnippet:
      'color palette of obsidian ink black, vermilion crimson, and burnished antique gold highlights, rich ceremonial atmosphere',
    tags: ['国风', '漫剧', '史诗'],
    tagsEn: ['Chinese style', 'Animated drama', 'Epic'],
    source: 'official',
    swatchColors: ['#111015', '#b8292f', '#e0a94f', '#f4dec2'],
  },
  {
    id: 'palette-champagne-slate',
    category: 'palette',
    name: '香槟冷灰高级感',
    nameEn: 'Champagne & Slate',
    description: 'Muted slate gray with warm champagne highlights for a polished urban drama look.',
    promptSnippet:
      'sophisticated muted slate gray and warm champagne gold color grading, clean editorial look',
    tags: ['都市', '高级感', '写实'],
    tagsEn: ['Urban', 'Luxury', 'Realism'],
    source: 'official',
    swatchColors: ['#1e2229', '#4a5260', '#c7b299', '#f2e8dc'],
  },
  {
    id: 'palette-violet-magenta',
    category: 'palette',
    name: '电光紫夜',
    nameEn: 'Electric Violet Dusk',
    description: 'Deep violet and magenta neon for a dreamy, suspenseful night scene.',
    promptSnippet:
      'vivid deep violet, ultraviolet mist, and magenta neon edge lighting, dreamy nocturnal palette',
    tags: ['夜景', '幻想', '霓虹'],
    tagsEn: ['Night scene', 'Fantasy', 'Neon'],
    source: 'official',
    swatchColors: ['#160f29', '#5a2ca0', '#e040fb', '#98e2ff'],
  },

  // ======================== 构图 (Composition) ========================
  {
    id: 'comp-vertical-rule-thirds',
    category: 'composition',
    name: '9:16 竖屏三分构图',
    nameEn: '9:16 Vertical Rule of Thirds',
    description: 'Place the subject in the upper third and leave the bottom clear for subtitles.',
    promptSnippet:
      'vertical 9:16 framing, subject positioned in upper-third rule-of-thirds intersection, clean headroom, lower quarter uncluttered for dialogue subtitles',
    tags: ['竖屏短剧', '字幕安全区'],
    tagsEn: ['Portrait drama', 'Subtitle safe area'],
    source: 'official',
    aspectHint: '9:16',
  },
  {
    id: 'comp-ots-confrontation',
    category: 'composition',
    name: '过肩对峙镜头',
    nameEn: 'Over-the-Shoulder Confrontation',
    description: 'Frame a tense conversation past a blurred shoulder to catch the other person’s subtle reactions.',
    promptSnippet:
      'over-the-shoulder two-shot composition, blurred foreground silhouette framing the speaker in sharp focus, intense dramatic tension',
    tags: ['对话', '冲突', '反转'],
    tagsEn: ['Dialogue', 'Conflict', 'Plot twist'],
    source: 'official',
  },
  {
    id: 'comp-dutch-suspense',
    category: 'composition',
    name: '荷兰角斜构图',
    nameEn: 'Dutch Angle Suspense',
    description: 'Tilt the horizon by 12 degrees to convey unease and urgency.',
    promptSnippet:
      'subtle 12-degree Dutch tilt composition, diagonal leading lines, psychological tension and urgency',
    tags: ['悬疑', '高潮', '危机'],
    tagsEn: ['Mystery', 'Climax', 'Danger'],
    source: 'official',
  },
  {
    id: 'comp-low-angle-hero',
    category: 'composition',
    name: '低机位仰拍气场',
    nameEn: 'Low-Angle Heroic Frame',
    description: 'Shoot from below to give the subject a commanding presence and emphasize towering architecture.',
    promptSnippet:
      'dramatic low-angle upward framing, towering architectural background converging overhead, heroic dominant presence',
    tags: ['爽剧名场面', '气场', '动作'],
    tagsEn: ['Standout moment', 'Presence', 'Action'],
    source: 'official',
  },

  // ======================== 节奏 (Rhythm) ========================
  {
    id: 'rhythm-hook-3s',
    category: 'rhythm',
    name: '3秒黄金钩子快剪',
    nameEn: '3s Viral Hook Pacing',
    description: 'Open with a burst of motion, then freeze on an eye close-up within the first three seconds.',
    promptSnippet:
      'snappy kinetic motion, sudden dramatic eye-contact pause at climax, high-retention 3-second short-drama hook pacing',
    tags: ['黄金3秒', '开场', '快节奏'],
    tagsEn: ['Three-second hook', 'Opening', 'Fast pacing'],
    source: 'official',
  },
  {
    id: 'rhythm-slow-tension',
    category: 'rhythm',
    name: '慢镜头情绪拉满',
    nameEn: 'Slow-Motion Emotional Beat',
    description: 'Slow down rain, hair, and fabric to give an inner monologue or a revealing glance room to breathe.',
    promptSnippet:
      'graceful slow-motion movement, drifting rain droplets and subtle fabric motion, lingering emotional suspense',
    tags: ['情感', '独白', '慢动作'],
    tagsEn: ['Emotion', 'Monologue', 'Slow motion'],
    source: 'official',
  },
  {
    id: 'rhythm-action-impact',
    category: 'rhythm',
    name: '动作打击顿挫感',
    nameEn: 'Action Impact Beat',
    description: 'Build anticipation, then cut to a sudden burst of motion for a fight or chase.',
    promptSnippet:
      'explosive kinetic burst with crisp motion blur, sharp anticipation pose followed by decisive strike',
    tags: ['动作', '漫剧打斗', '爆发'],
    tagsEn: ['Action', 'Animated combat', 'Burst'],
    source: 'official',
  },

  // ======================== 相机 (Camera) ========================
  {
    id: 'cam-dolly-in-closeup',
    category: 'camera',
    name: '推近特写 (Dolly In)',
    nameEn: 'Slow Dolly-In Close-up',
    description: 'Move steadily toward the eyes to pick up subtle changes in expression.',
    promptSnippet:
      'smooth slow dolly-in camera movement closing into an expressive medium close-up, shallow 85mm f/1.4 depth of field',
    tags: ['推镜', '微表情', '特写'],
    tagsEn: ['Push-in', 'Microexpressions', 'Close-up'],
    source: 'official',
  },
  {
    id: 'cam-orbit-hero',
    category: 'camera',
    name: '环绕弧线运镜 (Orbit)',
    nameEn: 'Dramatic Orbit Arc',
    description: 'Arc around the subject to reveal the surroundings and emphasize a turning point.',
    promptSnippet:
      'cinematic 90-degree orbital camera arc around the subject, parallax background lights sweeping past',
    tags: ['环绕', '觉醒', '名场面'],
    tagsEn: ['Orbit', 'Awakening', 'Standout moment'],
    source: 'official',
  },
  {
    id: 'cam-handheld-chase',
    category: 'camera',
    name: '手持呼吸跟拍',
    nameEn: 'Handheld Tracking Follow',
    description: 'Follow a running or stealthy character with a subtle, natural handheld sway.',
    promptSnippet:
      'immersive handheld tracking shot following closely behind/beside the character, dynamic 35mm wide-angle energy',
    tags: ['跟拍', '追逐', '临场感'],
    tagsEn: ['Tracking', 'Chase', 'Immersive'],
    source: 'official',
  },
  {
    id: 'cam-crane-reveal',
    category: 'camera',
    name: '升降大景揭示 (Crane Up)',
    nameEn: 'Crane Up Establishing Reveal',
    description: 'Rise from a street-level detail to reveal a panoramic neon skyline.',
    promptSnippet:
      'sweeping crane-up camera reveal rising from street-level subject to panoramic glowing skyline',
    tags: ['空镜', '开篇', '大场面'],
    tagsEn: ['Establishing shot', 'Opening', 'Grand scale'],
    source: 'official',
  },
];

export const QUICK_PROMPT_TEMPLATES: Array<{
  id: string;
  label: string;
  modality: 'image' | 'video' | 'script' | 'audio';
  prompt: string;
}> = [
  {
    id: 'qp-short-drama-rain',
    label: 'Neon Showdown in the Rain',
    modality: 'image',
    prompt:
      'A stern detective in a black trench coat stops beneath an umbrella and looks back. Wet asphalt reflects cyan and amber neon. Cinematic opening frame, vertical 9:16.',
  },
  {
    id: 'qp-comic-changan',
    label: 'Cyber Chang’an Rooftop Swordsman',
    modality: 'image',
    prompt:
      'Holographic lanterns flicker over Zhuque Avenue in cyberpunk Chang’an at night. A swordsman in a dark Tang-style robe stands on a rooftop, his black-and-gold mechanical arm glinting bronze. Chinese cyberpunk motion comic style.',
  },
  {
    id: 'qp-i2v-dolly',
    label: 'Slow Dolly-In with Wind and Rain',
    modality: 'video',
    prompt:
      'Slowly dolly in toward the subject’s eyes. Fine rain falls diagonally, wet hair and the coat hem sway in the wind, and neon reflections ripple as the subject’s expression shifts from wary to shocked.',
  },
  {
    id: 'qp-tts-suspense',
    label: 'Suspense Voice-Over',
    modality: 'audio',
    prompt: '“On that rainy night three years ago, it wasn’t a person who disappeared. An entire memory was erased.”',
  },
];
