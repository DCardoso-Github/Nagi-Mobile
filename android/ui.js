import {
  House,
  LibraryBig,
  BookOpenCheck,
  Layers,
  ChartNoAxesCombined,
  BookOpen,
  Settings,
  Ellipsis,
  Plus,
  Database,
  ArrowLeft,
  Headphones,
  Volume2,
  Sun,
  Moon,
  ChevronRight,
  Cloud,
  RefreshCw,
  ScanText,
  Trash2,
  Star,
  Video,
  SlidersHorizontal,
  BookMarked,
  Clock3,
  Flame,
  CalendarDays,
  Download,
  FolderOpen,
  Bookmark,
  FileText,
  GraduationCap,
  Play,
  Check,
  Search,
  Pencil,
  Type,
  Languages,
  Wrench,
  X,
  Target,
  AudioLines,
  Palette,
  ArchiveRestore,
  ArrowRight,
  SquareStack,
  Info,
  CirclePlus,
  PanelLeft,
  RotateCcw,
  RotateCw,
  MonitorSmartphone, Wifi, Triangle, Image,
  Pause,
} from 'lucide'
const icons = {
  home: House,
  library: LibraryBig,
  review: BookOpenCheck,
  cards: Layers,
  progress: ChartNoAxesCombined,
  dict: BookOpen,
  settings: Settings,
  more: Ellipsis,
  add: Plus,
  back: ArrowLeft,
  Escuta: Headphones,
  sound: Volume2,
  sun: Sun,
  moon: Moon,
  next: ChevronRight,
  sync: Cloud,
  refresh: RefreshCw,
  Mangá: ScanText,
  trash: Trash2,
  star: Star,
  Vídeo: Video,
  options: SlidersHorizontal,
  Novel: BookMarked,
  clock: Clock3,
  fire: Flame,
  calendar: CalendarDays,
  download: Download,
  folder: FolderOpen,
  mark: Bookmark,
  text: FileText,
  study: GraduationCap,
  play: Play,
  check: Check,
  search: Search,
  edit: Pencil,
  type: Type,
  language: Languages,
  tools: Wrench,
  close: X,
  goal: Target,
  audio: AudioLines,
  palette: Palette,
  backup: ArchiveRestore,
  arrow: ArrowRight,
  deck: SquareStack,
  info: Info,
  create: CirclePlus,
  data: Database,
  panel: PanelLeft,
  previous: RotateCcw,
  forward: RotateCw,
  device: MonitorSmartphone,
  wifi: Wifi,
  google: Triangle,
  picture: Image,
  pause: Pause,
}
export const icon = (id) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true">' +
  (Object.prototype.hasOwnProperty.call(icons, id) ? icons[id] : FileText)
    .map(
      ([tag, a]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(a)
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ') +
        '/>',
    )
    .join('') +
  '</svg>'
export const tabs = {
  home: 'Início',
  library: 'Biblioteca',
  review: 'Revisar',
  cards: 'Cartões',
  progress: 'Progresso',
  dict: 'Dicionário',
  tools: 'Ferramentas',
  sync: 'Transferir',
  trash: 'Lixeira',
  settings: 'Ajustes',
  more: 'Mais',
}
export const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
export const btn = (a, name, cls = '', i = '') =>
  '<button class="' + cls + '" data-action="' + a + '" data-i="' + esc(i) + '">' + name + '</button>'
export const tool = (a, id, label, i = '') =>
  '<button class="tool" aria-label="' +
  esc(label) +
  '" data-action="' +
  a +
  '" data-i="' +
  esc(i) +
  '">' +
  icon(id) +
  '</button>'
export const tile = (a, id, title, caption = '', i = '') =>
  btn(
    a,
    '<i>' +
      icon(id) +
      '</i><span>' +
      esc(title) +
      (caption ? '<small>' + esc(caption) + '</small>' : '') +
      '</span>' +
      icon('next'),
    'tile',
    i,
  )
export const title = (id, label, action = '') =>
  '<div class="row heading"><h1><i>' + icon(id) + '</i>' + label + '</h1>' + action + '</div>'
export const select = (id, items, value, label) =>
  '<select id="' +
  id +
  '" aria-label="' +
  esc(label) +
  '">' +
  items
    .map(
      ([v, name]) =>
        '<option value="' +
        esc(v) +
        '" ' +
        (String(v) === String(value) ? 'selected' : '') +
        '>' +
        esc(name) +
        '</option>',
    )
    .join('') +
  '</select>'
export const sections = [
  ['palette', 'Aparência', 'Tema, fontes e interface', ['theme', 'compact', 'font', 'dictSize']],
  ['goal', 'Metas de estudo', 'Imersão e nível JLPT', ['goal', 'level']],
  [
    'review',
    'Revisão',
    'Agendamento, ordem e limites',
    [
      'newMax',
      'reviewMax',
      'sessionMax',
      'retention', 'retry', 'maximum', 'cooldown',
      'order',
      'priority',
      'newOrder',
      'hideRelated',
      'writing',
      'front',
      'grades',
      'auto',
    ],
  ],
  [
    'audio',
    'Pronúncia e áudio',
    'Voz japonesa e reprodução',
    ['tts', 'rate', 'volume', 'speed', 'normalize', 'enhanceVoice'],
  ],
  [
    'Novel',
    'Livros e audiolivros',
    'Página, orientação e texto',
    ['paper', 'vertical', 'size', 'line', 'font', 'furigana', 'speed'],
  ],
  [
    'Vídeo',
    'Vídeo e legendas',
    'Reprodução, pausa e sincronização',
    ['speed', 'pause', 'repeat', 'delay', 'subtitleSize', 'font'],
  ],
  [
    'Mangá',
    'Mangá',
    'Direção, ampliação e imagem',
    ['fit', 'rtl', 'tap', 'spread', 'gap', 'zoom', 'contrast', 'bright', 'gray', 'invert', 'paper'],
  ],
]
const fields = {
  theme: ['Tema', ['Sistema', 'Claro', 'Escuro']],
  compact: ['Capas compactas'],
  goal: ['Meta diária em minutos', 1, 1440],
  level: ['Meta de JLPT', ['N5', 'N4', 'N3', 'N2', 'N1']],
  font: ['Fonte do japonês', ['Sem serifa', 'Com serifa']],
  size: ['Tamanho do texto (px)', 14, 48],
  line: ['Entrelinhas', 1.2, 3, 0.05],
  vertical: ['Leitura vertical'],
  furigana: ['Exibir furigana do EPUB'],
  paper: ['Fundo', ['Aplicativo', 'Claro', 'Papel', 'Noite', 'Preto', 'Floresta']],
  dictSize: ['Texto do dicionário (px)', 14, 32],
  newMax: ['Novos por dia', 0, 9999],
  reviewMax: ['Revisões por dia', 0, 9999],
  sessionMax: ['Cartões por sessão', 0, 9999],
  order: ['Ordem da fila', ['Revisões primeiro', 'Novos primeiro', 'Alternar']],
  priority: ['Prioridade', ['Vencimento', 'Dificuldade', 'Risco de esquecimento']],
  hideRelated: ['Adiar cartões do mesmo termo'],
  newOrder: ['Ordem dos novos', ['Mais antigos', 'Mais recentes', 'Aleatório']],
  writing: ['Praticar a escrita antes de revelar'],
  front: ['Frente do cartão', ['Frase', 'Palavra', 'Leitura']],
  retention: ['Retenção desejada (%)', 75, 98],
  retry: ['Repetir após erro (min)', 1, 1440],
  maximum: ['Intervalo máximo (dias)', 1, 36500],
  cooldown: ['Intervalo mínimo do Instant (min)', 1, 1440],
  auto: ['Ouvir ao revelar a resposta'],
  grades: ['Botões de resposta', ['Dois', 'Quatro']],
  tts: ['Usar voz japonesa do Android quando faltar áudio'],
  rate: ['Velocidade da voz', 0.5, 2, 0.05],
  volume: ['Volume (%)', 0, 100],
  speed: ['Velocidade da reprodução', 0.5, 2.5, 0.05],
  pause: ['Pausar no fim da fala'],
  repeat: ['Repetir a fala'],
  delay: ['Atraso da legenda (s)', -60, 60, 0.1],
  fit: ['Ajustar imagem', ['Página inteira', 'Largura']],
  spread: ['Página dupla'],
  gap: ['Espaço entre páginas (px)', 0, 30],
  gray: ['Tons de cinza'],
  invert: ['Inverter cores'],
  tap: ['Virar com toque nas bordas'],
  rtl: ['Virar da direita para a esquerda'],
  zoom: ['Ampliação (%)', 75, 300, 5],
  contrast: ['Contraste (%)', 50, 180, 5],
  bright: ['Brilho (%)', 50, 150, 5],
  subtitleSize: ['Tamanho da legenda (px)', 14, 48],
  normalize: ['Equilibrar o volume de gravações'],
  enhanceVoice: ['Realçar voz e reduzir música em novos cartões'],
}
export function options(i, p) {
  return (
    (i === 2
      ? '<p class="hint">O agendamento FSRS considera suas respostas e a retenção desejada. Use zero para deixar um limite livre.</p>'
      : '') +
    sections[i][3]
      .map((k) => {
        const [label, a, b, step = 1] = fields[k]
        const input = Array.isArray(a)
          ? select(
              'pref-' + k,
              a.map((v) => [v, v]),
              p[k],
              label,
            )
          : a != null
            ? '<input id="pref-' +
              k +
              '" required type="number" value="' +
              esc(p[k]) +
              '" min="' +
              a +
              '" max="' +
              b +
              '" step="' +
              step +
              '">'
            : '<input id="pref-' + k + '" type="checkbox" ' + (p[k] ? 'checked' : '') + '>'
        const heading=i===2&&({newMax:'Limites diários e sessão',retention:'Agendamento · todos os baralhos',order:'Ordem de estudo',writing:'Apresentação do cartão'})[k]
        return (heading?'<h3 class="option-heading">'+heading+'</h3>':'')+'<label class="option"><span>' + (k==='grades'?'Respostas · todos os baralhos':label) + '</span>' + input + '</label>'
      })
      .join('')
  )
}
export function dailyView(stats, goal, due) {
  const { today, week, streak } = stats,
    mins = Math.floor(today.seconds / 60)
  const max = Math.max(60, ...week.map((d) => d.seconds))
  const metric = (id, name, value) =>
    '<div class="metric ' +
    id +
    '"><i>' +
    icon(id) +
    '</i><span><small>' +
    name +
    '</small><b>' +
    value +
    '</b></span></div>'
  return (
    '<section class="box day"><div class="row"><h2>Seu dia</h2>' +
    tool('pref', 'options', 'Alterar meta', 1) +
    '</div><div class="metrics">' +
    metric('clock', 'Meta de imersão', mins + ' / ' + goal + ' min') +
    metric('fire', 'Sequência', streak + (streak === 1 ? ' dia' : ' dias')) +
    metric('cards', 'Para revisar', due ? due + (due === 1 ? ' cartão' : ' cartões') : 'Em dia') +
    metric('progress', 'Últimos 7 dias', Math.floor(week.reduce((n, d) => n + d.seconds, 0) / 60) + ' min') +
    '</div><progress value="' +
    Math.min(today.seconds, goal * 60) +
    '" max="' +
    goal * 60 +
    '"></progress><div class="row"><small>' +
    (mins >= goal ? 'Meta alcançada' : goal - mins + ' min para completar a meta') +
    '</small><div class="bars" aria-hidden="true">' +
    week.map((d) => '<b style="height:' + Math.max(12, (100 * d.seconds) / max) + '%"></b>').join('') +
    '</div></div></section>'
  )
}
