(() => {
  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');

  // ---- Camera state (all positions in meters, world space) ----
  const camera = {
    x: 0,          // world x the view is centered on (meters)
    y: 0,          // world y the view is centered on (meters)
    pxPerMeter: 60  // zoom level: pixels per meter
  };
  const ZOOM_MIN = 10;
  const ZOOM_MAX = 300;
  const PAN_SPEED = 4;      // meters/sec at zoom = pxPerMeter (scaled by zoom below)
  const ZOOM_SPEED = 1.6;   // multiplier per second
  const CARDINAL_SNAP_DEG = 6;
  const PROJECT_SCHEMA_VERSION = 2;
  const THEME_STORAGE_KEY = 'leilighetDesigner.themeMode';
  const LANGUAGE_STORAGE_KEY = 'leilighetDesigner.language';

  // ---- Items storage ----
  // wall:     { id, type:'wall', x1, y1, x2, y2 }
  // door:     { id, type:'door', x1, y1, x2, y2 }
  // object:   { id, type:'object', x, y, width, height, name, color }
  // radiator: { id, type:'radiator', x, y, width, height, name, color }
  // circle:   { id, type:'circle', x, y, diameter, name, color }
  // outlet:   { id, type:'outlet', x, y }  -- fixed size, see OUTLET_WIDTH/OUTLET_HEIGHT
  let items = [];
  let nextId = 1;
  const OUTLET_WIDTH = 0.04;
  const OUTLET_HEIGHT = 0.07;
  const SAVE_STORAGE_PREFIX = 'leilighetDesigner.save.';
  const LAST_SAVE_KEY = 'leilighetDesigner.lastSaveName';
  const LAST_PROJECT_KEY = 'leilighetDesigner.lastProject';
  const COLOR_OPTIONS = [
    { name: 'Blå', value: '#64aaf0' },
    { name: 'Rød', value: '#e6473c' },
    { name: 'Grønn', value: '#4aa36a' },
    { name: 'Gul', value: '#f2d24b' },
    { name: 'Oransje', value: '#f28a2b' },
    { name: 'Lilla', value: '#a56cf5' },
    { name: 'Rosa', value: '#e56fb2' },
    { name: 'Turkis', value: '#36c4c5' },
    { name: 'Brun', value: '#a67c52' },
    { name: 'Grå', value: '#9aa5b1' },
  ];

  // ---- Pending click / move state ----
  let pendingPoint = null; // {x, y} in world meters, snapped
  let editingItemId = null; // id of the item currently being edited, or null when adding new
  let pendingObjectType = 'object'; // 'object' or 'radiator' — which type the object form will create
  let currentLinearType = 'wall'; // 'wall' | 'door' for the shared line form
  let currentSaveName = '';
  let lastClickClient = { x: 0, y: 0 };
  let lastMouseWorld = { x: 0, y: 0 };
  let movingItemState = null; // { id, type, halfDx, halfDy, previewX, previewY }
  let wallDraftState = null; // { type, x1, y1, x2, y2 }
  let hoveredObjectId = null;
  let hoveredRoomAreaM2 = null;
  let undoStack = [];
  let redoStack = [];
  let themeMode = localStorage.getItem(THEME_STORAGE_KEY) || 'dark';
  let currentLanguage = localStorage.getItem(LANGUAGE_STORAGE_KEY) || document.documentElement.lang || 'no';
  if (currentLanguage !== 'no' && currentLanguage !== 'en') currentLanguage = 'no';

  const I18N = {
    no: {
      appTitle: 'Leilighet Designer',
      file: 'Fil',
      fileMenuTitle: 'Fil',
      fileMenuButtonTitle: 'Filmeny',
      newFile: 'Ny fil',
      save: 'Lagre',
      saveAs: 'Lagre som',
      exportCode: 'Eksporter kode',
      importCode: 'Importer kode',
      savedFiles: 'Lagrede filer',
      close: 'Lukk',
      createdBy: 'Laget av Henning Trillhus',
      zoomLabel: 'Zoom:',
      cameraLabel: 'Kamera:',
      helpMove: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / <kbd>◄▲▼►</kbd> — flytt kamera',
      helpZoom: '<kbd>Q</kbd>/<kbd>PageDown</kbd> zoom ut &nbsp; <kbd>E</kbd>/<kbd>PageUp</kbd> zoom inn',
      helpAdd: 'Klikk i rutenettet — legg til vegg, gjenstand, radiator, sirkel eller strømuttak',
      helpEdit: 'Klikk på et element — rediger det',
      snapToGrid: 'Fest til rutenett (0.1 m)',
      clearAll: 'Tom alt',
      itemListTitle: 'Elementer',
      walls: 'Vegger',
      doors: 'Dorer',
      objects: 'Gjenstander',
      radiators: 'Radiatorer',
      circles: 'Sirkler',
      outlets: 'Stromuttak',
      settings: 'Innstillinger',
      settingsTitle: 'Innstillinger',
      settingsThemeLabel: 'Fargetema',
      settingsLanguageLabel: 'Sprak',
      languageNo: 'Norsk',
      languageEn: 'English',
      chooserTitle: 'Legg til',
      chooseWall: 'Vegg',
      chooseDoor: 'Dor',
      chooseObject: 'Gjenstand',
      chooseRadiator: 'Radiator',
      chooseCircle: 'Sirkel',
      chooseOutlet: 'Stromuttak',
      undoTitle: 'Angre',
      redoTitle: 'Gjor om',
      togglePanelTitle: 'Skjul/vis panel',
      wallDirLabel: 'Retning (grader)',
      wallDirHint: '0° = hoyre (ost)   90° = opp (nord)   180° = venstre (vest)   270° = ned (sor)',
      dirRight: 'Hoyre →',
      dirUp: 'Opp ↑',
      dirLeft: 'Venstre ←',
      dirDown: 'Ned ↓',
      wallLenLabel: 'Lengde (meter)',
      objHint: 'X/Y er nedre venstre hjorne pa gjenstanden.',
      widthLabel: 'Bredde (m)',
      heightLabel: 'Hoyde (m)',
      nameLabel: 'Navn',
      colorLabel: 'Farge',
      diameterLabel: 'Diameter (m)',
      outletFixedHint: 'Fast storrelse: 0.04 x 0.07 m',
      move: 'Flytt',
      cancel: 'Avbryt',
      exportTitle: 'Eksporter design',
      exportCodeLabel: 'Kode (kopier og del med noen)',
      copyCode: 'Kopier kode',
      importTitle: 'Importer design',
      importCodeLabel: 'Lim inn kode',
      importPlaceholder: 'Lim inn koden her...',
      generate: 'Generer',
      themeDark: 'Mørk',
      themeLight: 'Lys',
      roomPrefix: 'Rom',
      noName: 'Uten navn',
      delete: 'Slett',
      copy: 'Kopier',
      noSavedFiles: 'Ingen lagrede filer enna.',
      savePrompt: 'Navn pa filen:',
      copiedTo: 'Kopiert til: {name}',
      copyFailed: 'Kunne ikke kopiere: {name}',
      deleteSaveConfirm: "Slette lagret fil '{name}'?",
      deleted: 'Slettet: {name}',
      saved: 'Lagret: {name}',
      opened: 'Apnet: {name}',
      openFailed: 'Kunne ikke apne: {name}',
      newProjectCreated: 'Ny fil opprettet',
      clearAllConfirm: 'Slette alt?',
      newFileConfirm: 'Opprette ny fil og tomme arbeidsomradet?',
      codeCopied: 'Kode kopiert',
      codeCopyManual: 'Kunne ikke kopiere automatisk - marker og kopier manuelt',
      importErrPasteFirst: 'Lim inn en kode forst.',
      importErrInvalidCode: 'Ugyldig kode. Sjekk at hele koden ble limt inn.',
      importErrInvalidDesign: 'Koden inneholder ikke et gyldig design.',
      imported: 'Design importert',
      wallNew: 'Ny vegg',
      wallEdit: 'Rediger vegg',
      wallAdd: 'Legg til vegg',
      wallDelete: 'Slett vegg',
      wallSaveChanges: 'Lagre endringer',
      doorNew: 'Ny dor',
      doorEdit: 'Rediger dor',
      doorAdd: 'Legg til dor',
      doorDelete: 'Slett dor',
      objectNew: 'Ny gjenstand',
      objectEdit: 'Rediger gjenstand',
      objectAdd: 'Legg til gjenstand',
      objectDelete: 'Slett gjenstand',
      radiatorNew: 'Ny radiator',
      radiatorEdit: 'Rediger radiator',
      radiatorAdd: 'Legg til radiator',
      radiatorDelete: 'Slett radiator',
      circleNew: 'Ny sirkel',
      circleEdit: 'Rediger sirkel',
      circleAdd: 'Legg til sirkel',
      circleDelete: 'Slett sirkel',
      outletNew: 'Nytt stromuttak',
      outletEdit: 'Rediger stromuttak',
      outletAdd: 'Legg til stromuttak',
      outletDelete: 'Slett stromuttak',
      sofaDefault: 'Sofa',
      radiatorDefault: 'Radiator',
      circleDefault: 'Sirkel',
    },
    en: {
      appTitle: 'Apartment Designer',
      file: 'File',
      fileMenuTitle: 'File',
      fileMenuButtonTitle: 'File menu',
      newFile: 'New file',
      save: 'Save',
      saveAs: 'Save as',
      exportCode: 'Export code',
      importCode: 'Import code',
      savedFiles: 'Saved files',
      close: 'Close',
      zoomLabel: 'Zoom:',
      cameraLabel: 'Camera:',
      helpMove: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / <kbd>◄▲▼►</kbd> - move camera',
      helpZoom: '<kbd>Q</kbd>/<kbd>PageDown</kbd> zoom out &nbsp; <kbd>E</kbd>/<kbd>PageUp</kbd> zoom in',
      helpAdd: 'Click in the grid - add wall, object, radiator, circle or outlet',
      helpEdit: 'Click an element - edit it',
      snapToGrid: 'Snap to grid (0.1 m)',
      clearAll: 'Clear all',
      itemListTitle: 'Elements',
      walls: 'Walls',
      doors: 'Doors',
      objects: 'Objects',
      radiators: 'Radiators',
      circles: 'Circles',
      outlets: 'Outlets',
      settings: 'Settings',
      settingsTitle: 'Settings',
      settingsThemeLabel: 'Theme',
      settingsLanguageLabel: 'Language',
      languageNo: 'Norwegian',
      languageEn: 'English',
      chooserTitle: 'Add',
      chooseWall: 'Wall',
      chooseDoor: 'Door',
      chooseObject: 'Object',
      chooseRadiator: 'Radiator',
      chooseCircle: 'Circle',
      chooseOutlet: 'Outlet',
      undoTitle: 'Undo',
      redoTitle: 'Redo',
      togglePanelTitle: 'Show/hide panel',
      wallDirLabel: 'Direction (degrees)',
      wallDirHint: '0° = right (east)   90° = up (north)   180° = left (west)   270° = down (south)',
      dirRight: 'Right →',
      dirUp: 'Up ↑',
      dirLeft: 'Left ←',
      dirDown: 'Down ↓',
      wallLenLabel: 'Length (meters)',
      objHint: 'X/Y is the bottom-left corner of the object.',
      widthLabel: 'Width (m)',
      heightLabel: 'Height (m)',
      nameLabel: 'Name',
      colorLabel: 'Color',
      diameterLabel: 'Diameter (m)',
      outletFixedHint: 'Fixed size: 0.04 x 0.07 m',
      move: 'Move',
      cancel: 'Cancel',
      exportTitle: 'Export design',
      exportCodeLabel: 'Code (copy and share)',
      copyCode: 'Copy code',
      importTitle: 'Import design',
      importCodeLabel: 'Paste code',
      importPlaceholder: 'Paste the code here...',
      generate: 'Generate',
      themeDark: 'Dark',
      themeLight: 'Light',
      roomPrefix: 'Room',
      noName: 'Unnamed',
      delete: 'Delete',
      copy: 'Copy',
      noSavedFiles: 'No saved files yet.',
      savePrompt: 'File name:',
      copiedTo: 'Copied to: {name}',
      copyFailed: 'Could not copy: {name}',
      deleteSaveConfirm: "Delete saved file '{name}'?",
      deleted: 'Deleted: {name}',
      saved: 'Saved: {name}',
      opened: 'Opened: {name}',
      openFailed: 'Could not open: {name}',
      newProjectCreated: 'New file created',
      clearAllConfirm: 'Delete everything?',
      newFileConfirm: 'Create new file and clear workspace?',
      codeCopied: 'Code copied',
      codeCopyManual: 'Could not copy automatically - select and copy manually',
      importErrPasteFirst: 'Paste a code first.',
      importErrInvalidCode: 'Invalid code. Check that the full code was pasted.',
      importErrInvalidDesign: 'The code does not contain a valid design.',
      imported: 'Design imported',
      wallNew: 'New wall',
      wallEdit: 'Edit wall',
      wallAdd: 'Add wall',
      wallDelete: 'Delete wall',
      wallSaveChanges: 'Save changes',
      doorNew: 'New door',
      doorEdit: 'Edit door',
      doorAdd: 'Add door',
      doorDelete: 'Delete door',
      objectNew: 'New object',
      objectEdit: 'Edit object',
      objectAdd: 'Add object',
      objectDelete: 'Delete object',
      radiatorNew: 'New radiator',
      radiatorEdit: 'Edit radiator',
      radiatorAdd: 'Add radiator',
      radiatorDelete: 'Delete radiator',
      circleNew: 'New circle',
      circleEdit: 'Edit circle',
      circleAdd: 'Add circle',
      circleDelete: 'Delete circle',
      outletNew: 'New outlet',
      outletEdit: 'Edit outlet',
      outletAdd: 'Add outlet',
      outletDelete: 'Delete outlet',
      sofaDefault: 'Sofa',
      radiatorDefault: 'Radiator',
      circleDefault: 'Circle',
    },
  };

  function t(key, params = null) {
    const table = I18N[currentLanguage] || I18N.no;
    const fallback = I18N.no;
    let text = table[key] ?? fallback[key] ?? key;
    if (!params) return text;
    Object.keys(params).forEach((paramKey) => {
      text = text.replace(new RegExp(`\\{${paramKey}\\}`, 'g'), String(params[paramKey]));
    });
    return text;
  }

  function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  const THEME_COLORS = {
    dark: {
      canvasBg: '#12161c',
      gridBg: '#12161c',
      gridAxis: 'rgba(120,170,255,0.55)',
      gridFive: 'rgba(255,255,255,0.14)',
      gridMinor: 'rgba(255,255,255,0.06)',
      wall: '#f2b134',
      wallEdge: '#3a2a08',
      door: '#55d6be',
      doorEdge: '#17463f',
      label: '#ffffff',
      uiText: '#e8ecf1',
      guide: 'rgba(255,255,255,0.8)',
      guideText: '#ffffff',
      guideFill: 'rgba(18,22,28,0.88)',
    },
    light: {
      canvasBg: '#ffffff',
      gridBg: '#ffffff',
      gridAxis: 'rgba(0,0,0,0.45)',
      gridFive: 'rgba(0,0,0,0.18)',
      gridMinor: 'rgba(0,0,0,0.08)',
      wall: '#111111',
      wallEdge: '#ffffff',
      door: '#2e4f46',
      doorEdge: '#0f201c',
      label: '#111111',
      uiText: '#111111',
      guide: 'rgba(17,17,17,0.72)',
      guideText: '#111111',
      guideFill: 'rgba(255,255,255,0.92)',
    },
  };

  function getThemeColors() {
    return THEME_COLORS[themeMode] || THEME_COLORS.dark;
  }

  function applyTheme(nextTheme) {
    themeMode = nextTheme === 'light' ? 'light' : 'dark';
    document.body.dataset.theme = themeMode;
    localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    const themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn) themeBtn.textContent = themeMode === 'light' ? t('themeLight') : t('themeDark');
    draw();
  }

  function captureStateForHistory() {
    return buildProjectState();
  }

  function refreshHistoryButtons() {
    const undoBtn = document.getElementById('undoBtn');
    const redoBtn = document.getElementById('redoBtn');
    if (undoBtn) undoBtn.disabled = undoStack.length === 0;
    if (redoBtn) redoBtn.disabled = redoStack.length === 0;
  }

  function recordHistorySnapshot() {
    undoStack.push(captureStateForHistory());
    if (undoStack.length > 100) undoStack.shift();
    redoStack = [];
    refreshHistoryButtons();
  }

  function restoreHistoryState(state) {
    applyProjectState(state);
    refreshHistoryButtons();
  }

  function undoHistory() {
    if (!undoStack.length) return;
    redoStack.push(captureStateForHistory());
    restoreHistoryState(undoStack.pop());
  }

  function redoHistory() {
    if (!redoStack.length) return;
    undoStack.push(captureStateForHistory());
    restoreHistoryState(redoStack.pop());
  }

  function resetHistory() {
    undoStack = [];
    redoStack = [];
    refreshHistoryButtons();
  }

  function setPaletteValue(palette, value) {
    palette.dataset.value = value;
    palette.querySelectorAll('.colorSwatch').forEach((button) => {
      button.classList.toggle('active', button.dataset.value === value);
    });
  }

  function getPaletteValue(palette) {
    return palette?.dataset.value || COLOR_OPTIONS[0].value;
  }

  // ---- Coordinate conversion ----
  // World y is "up positive"; screen y is "down positive" -> flip.
  function worldToScreen(wx, wy) {
    const sx = canvas.width / 2 + (wx - camera.x) * camera.pxPerMeter;
    const sy = canvas.height / 2 - (wy - camera.y) * camera.pxPerMeter;
    return [sx, sy];
  }
  function screenToWorld(sx, sy) {
    const wx = (sx - canvas.width / 2) / camera.pxPerMeter + camera.x;
    const wy = -(sy - canvas.height / 2) / camera.pxPerMeter + camera.y;
    return [wx, wy];
  }

  // ---- Input state ----
  const keys = new Set();
  window.addEventListener('keydown', (e) => {
    // ignore key handling while typing in a form field
    if (isTypingInForm(e.target)) return;
    if (e.key === 'PageUp' || e.key === 'PageDown') e.preventDefault();
    keys.add(e.key.toLowerCase());
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.key.toLowerCase());
  });
  function isTypingInForm(el) {
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
  }

  // ---- Main loop: handle continuous camera movement ----
  let lastTime = performance.now();
  function tick(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    const moveAmount = (PAN_SPEED * dt) * (60 / camera.pxPerMeter); // pan faster when zoomed out
    let dx = 0, dy = 0;
    if (keys.has('w') || keys.has('arrowup')) dy += moveAmount;
    if (keys.has('s') || keys.has('arrowdown')) dy -= moveAmount;
    if (keys.has('a') || keys.has('arrowleft')) dx -= moveAmount;
    if (keys.has('d') || keys.has('arrowright')) dx += moveAmount;
    camera.x += dx;
    camera.y += dy;

    if (keys.has('q')) camera.pxPerMeter /= Math.pow(ZOOM_SPEED, dt);
    if (keys.has('e')) camera.pxPerMeter *= Math.pow(ZOOM_SPEED, dt);
    if (keys.has('pageup')) camera.pxPerMeter *= Math.pow(ZOOM_SPEED, dt);
    if (keys.has('pagedown')) camera.pxPerMeter /= Math.pow(ZOOM_SPEED, dt);
    camera.pxPerMeter = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, camera.pxPerMeter));

    draw();
    updateHud();
    requestAnimationFrame(tick);
  }

  // ---- Drawing ----
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const theme = getThemeColors();
    ctx.fillStyle = theme.canvasBg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    drawGrid();
    items.forEach((item) => {
      if (movingItemState && item.id === movingItemState.id) return;
      if (item.type === 'wall' || item.type === 'door') drawWall(item);
      else if (item.type === 'object' || item.type === 'radiator') drawObject(item);
      else if (item.type === 'circle') drawCircle(item);
      else if (item.type === 'outlet') drawOutlet(item);
    });
    if (hoveredObjectId && !movingItemState && !wallDraftState) {
      const hoveredObject = items.find((item) => item.id === hoveredObjectId && item.type === 'object');
      if (hoveredObject) drawObjectDistanceGuide(hoveredObject);
    }
    if (movingItemState) {
      const item = items.find((it) => it.id === movingItemState.id);
      if (item) drawMovingItemPreview(item);
    }
    if (wallDraftState) drawWallDraft();
    if (pendingPoint) drawPendingMarker();
  }

  function drawWallDraft() {
    ctx.save();
    ctx.globalAlpha = 0.75;
    drawWall({
      type: wallDraftState.type,
      x1: wallDraftState.x1,
      y1: wallDraftState.y1,
      x2: wallDraftState.x2,
      y2: wallDraftState.y2,
    });
    ctx.restore();
  }

  function getObjectCenter(item) {
    return {
      x: item.x + item.width / 2,
      y: item.y + item.height / 2,
    };
  }

  function raySegmentIntersection(origin, direction, segmentStart, segmentEnd) {
    const rayX = direction.x;
    const rayY = direction.y;
    const segX = segmentEnd.x - segmentStart.x;
    const segY = segmentEnd.y - segmentStart.y;
    const denom = rayX * segY - rayY * segX;
    if (Math.abs(denom) < 1e-9) return null;

    const originToStartX = segmentStart.x - origin.x;
    const originToStartY = segmentStart.y - origin.y;
    const t = (originToStartX * segY - originToStartY * segX) / denom;
    const u = (originToStartX * rayY - originToStartY * rayX) / denom;
    if (t < 0 || u < 0 || u > 1) return null;

    return {
      x: origin.x + t * rayX,
      y: origin.y + t * rayY,
      distance: t * Math.hypot(rayX, rayY),
    };
  }

  function findDirectionalWallHit(origin, direction) {
    let closest = null;
    items.forEach((item) => {
      if (item.type !== 'wall' && item.type !== 'door') return;
      const hit = raySegmentIntersection(origin, direction, { x: item.x1, y: item.y1 }, { x: item.x2, y: item.y2 });
      if (!hit) return;
      if (!closest || hit.distance < closest.distance) {
        closest = hit;
      }
    });
    return closest;
  }

  function findDirectionalViewportHit(origin, direction) {
    const [leftTopX, leftTopY] = screenToWorld(0, 0);
    const [rightBottomX, rightBottomY] = screenToWorld(canvas.width, canvas.height);
    const minX = Math.min(leftTopX, rightBottomX);
    const maxX = Math.max(leftTopX, rightBottomX);
    const minY = Math.min(leftTopY, rightBottomY);
    const maxY = Math.max(leftTopY, rightBottomY);
    const bounds = [
      [{ x: minX, y: minY }, { x: maxX, y: minY }],
      [{ x: maxX, y: minY }, { x: maxX, y: maxY }],
      [{ x: maxX, y: maxY }, { x: minX, y: maxY }],
      [{ x: minX, y: maxY }, { x: minX, y: minY }],
    ];

    let closest = null;
    bounds.forEach(([start, end]) => {
      const hit = raySegmentIntersection(origin, direction, start, end);
      if (!hit) return;
      if (!closest || hit.distance < closest.distance) {
        closest = hit;
      }
    });
    return closest;
  }

  function drawGuideLabel(text, x, y, align = 'center', baseline = 'middle') {
    const theme = getThemeColors();
    ctx.save();
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    const paddingX = 5;
    const paddingY = 3;
    const metrics = ctx.measureText(text);
    const width = metrics.width + paddingX * 2;
    const height = 16;
    const left = align === 'center' ? x - width / 2 : (align === 'right' ? x - width : x);
    const top = baseline === 'middle' ? y - height / 2 : (baseline === 'bottom' ? y - height : y);
    ctx.fillStyle = theme.guideFill;
    ctx.strokeStyle = theme.guide;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(left, top, width, height, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = theme.guideText;
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  function drawObjectDistanceGuide(item) {
    const theme = getThemeColors();
    const directions = [
      { key: 'east', start: { x: item.x + item.width, y: item.y + item.height / 2 }, dx: 1, dy: 0 },
      { key: 'west', start: { x: item.x, y: item.y + item.height / 2 }, dx: -1, dy: 0 },
      { key: 'north', start: { x: item.x + item.width / 2, y: item.y + item.height }, dx: 0, dy: 1 },
      { key: 'south', start: { x: item.x + item.width / 2, y: item.y }, dx: 0, dy: -1 },
    ];

    const labelPositions = {
      east: { align: 'left', baseline: 'middle', offsetX: 10, offsetY: 0 },
      west: { align: 'right', baseline: 'middle', offsetX: -10, offsetY: 0 },
      north: { align: 'center', baseline: 'bottom', offsetX: 0, offsetY: -10 },
      south: { align: 'center', baseline: 'top', offsetX: 0, offsetY: 10 },
    };

    ctx.save();
    ctx.setLineDash([7, 6]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = theme.guide;
    ctx.fillStyle = theme.guide;

    directions.forEach((direction) => {
      const hit = findDirectionalWallHit(direction.start, { x: direction.dx, y: direction.dy }) ||
        findDirectionalViewportHit(direction.start, { x: direction.dx, y: direction.dy });
      if (!hit) return;
      const [originSx, originSy] = worldToScreen(direction.start.x, direction.start.y);
      const [hitSx, hitSy] = worldToScreen(hit.x, hit.y);
      ctx.beginPath();
      ctx.moveTo(originSx, originSy);
      ctx.lineTo(hitSx, hitSy);
      ctx.stroke();

      const midX = (originSx + hitSx) / 2;
      const midY = (originSy + hitSy) / 2;
      const edgeOffset = direction.dx !== 0 ? item.width / 2 : item.height / 2;
      const clearance = Math.max(0, hit.distance - edgeOffset);
      const label = `${clearance.toFixed(2)} m`;
      const labelPos = labelPositions[direction.key];
      drawGuideLabel(label, midX + labelPos.offsetX, midY + labelPos.offsetY, labelPos.align, labelPos.baseline);
    });

    ctx.restore();
  }

  function drawMovingItemPreview(item) {
    if (item.type === 'wall' || item.type === 'door') {
      drawWall(item, {
        cx: movingItemState.previewX,
        cy: movingItemState.previewY,
        halfDx: movingItemState.halfDx,
        halfDy: movingItemState.halfDy,
      });
    } else if (item.type === 'object' || item.type === 'radiator') {
      drawObject(item, { x: movingItemState.previewX, y: movingItemState.previewY });
    } else if (item.type === 'circle') {
      drawCircle(item, { x: movingItemState.previewX, y: movingItemState.previewY });
    } else if (item.type === 'outlet') {
      drawOutlet(item, { x: movingItemState.previewX, y: movingItemState.previewY });
    }
  }

  function withAlpha(hex, alpha) {
    const normalized = hex.replace('#', '');
    const red = parseInt(normalized.slice(0, 2), 16);
    const green = parseInt(normalized.slice(2, 4), 16);
    const blue = parseInt(normalized.slice(4, 6), 16);
    return `rgba(${red},${green},${blue},${alpha})`;
  }

  function drawGrid() {
    const theme = getThemeColors();
    const [wLeft, wTop] = screenToWorld(0, 0);
    const [wRight, wBottom] = screenToWorld(canvas.width, canvas.height);

    const minX = Math.floor(Math.min(wLeft, wRight));
    const maxX = Math.ceil(Math.max(wLeft, wRight));
    const minY = Math.floor(Math.min(wTop, wBottom));
    const maxY = Math.ceil(Math.max(wTop, wBottom));

    ctx.lineWidth = 1;

    // Minor lines (every meter)
    for (let x = minX; x <= maxX; x++) {
      const isAxis = x === 0;
      const isFive = x % 5 === 0;
      ctx.strokeStyle = isAxis ? theme.gridAxis : (isFive ? theme.gridFive : theme.gridMinor);
      const [sx] = worldToScreen(x, 0);
      ctx.beginPath();
      ctx.moveTo(sx + 0.5, 0);
      ctx.lineTo(sx + 0.5, canvas.height);
      ctx.stroke();
    }
    for (let y = minY; y <= maxY; y++) {
      const isAxis = y === 0;
      const isFive = y % 5 === 0;
      ctx.strokeStyle = isAxis ? theme.gridAxis : (isFive ? theme.gridFive : theme.gridMinor);
      const [, sy] = worldToScreen(0, y);
      ctx.beginPath();
      ctx.moveTo(0, sy + 0.5);
      ctx.lineTo(canvas.width, sy + 0.5);
      ctx.stroke();
    }

    // Meter labels along the axes (only if zoomed in enough to be legible)
    if (camera.pxPerMeter > 18) {
      ctx.fillStyle = theme.label;
      ctx.font = '10px sans-serif';
      for (let x = minX; x <= maxX; x++) {
        if (x % 5 !== 0 || x === 0) continue;
        const [sx, sy] = worldToScreen(x, 0);
        ctx.fillText(x + 'm', sx + 3, Math.min(Math.max(sy - 4, 12), canvas.height - 4));
      }
    }
  }

  function drawWall(wall, override = null) {
    const theme = getThemeColors();
    const isDoor = wall.type === 'door';
    let x1 = wall.x1;
    let y1 = wall.y1;
    let x2 = wall.x2;
    let y2 = wall.y2;
    if (override) {
      const halfDx = override.halfDx ?? (wall.x2 - wall.x1) / 2;
      const halfDy = override.halfDy ?? (wall.y2 - wall.y1) / 2;
      const centerX = override.cx ?? (wall.x1 + wall.x2) / 2;
      const centerY = override.cy ?? (wall.y1 + wall.y2) / 2;
      x1 = centerX - halfDx;
      y1 = centerY - halfDy;
      x2 = centerX + halfDx;
      y2 = centerY + halfDy;
    }
    const [screenX1, screenY1] = worldToScreen(x1, y1);
    const [screenX2, screenY2] = worldToScreen(x2, y2);

    ctx.lineCap = 'round';
    ctx.strokeStyle = isDoor ? theme.door : theme.wall;
    ctx.lineWidth = isDoor ? 6 : 8;
    ctx.beginPath();
    ctx.moveTo(screenX1, screenY1);
    ctx.lineTo(screenX2, screenY2);
    ctx.stroke();

    ctx.strokeStyle = isDoor ? theme.doorEdge : theme.wallEdge;
    ctx.lineWidth = 1;
    ctx.stroke();

    // endpoints
    ctx.fillStyle = isDoor ? theme.door : theme.wall;
    [[screenX1, screenY1], [screenX2, screenY2]].forEach(([px, py]) => {
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();
    });

    if (isDoor) {
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const swing = angle + Math.PI / 2;
      const hingeRadius = Math.min(14, Math.max(8, Math.hypot(screenX2 - screenX1, screenY2 - screenY1) * 0.18));
      ctx.strokeStyle = theme.door;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(screenX1, screenY1, hingeRadius, angle - Math.PI / 2, swing, false);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(screenX1, screenY1);
      ctx.lineTo(screenX1 + Math.cos(angle) * hingeRadius, screenY1 + Math.sin(angle) * hingeRadius);
      ctx.stroke();
    }

    // length label
    const midX = (screenX1 + screenX2) / 2;
    const midY = (screenY1 + screenY2) / 2;
    const len = Math.hypot(x2 - x1, y2 - y1);
    ctx.fillStyle = theme.label;
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(len.toFixed(2) + ' m', midX, midY - 10);
    ctx.textAlign = 'left';
  }

  function drawObject(obj, override = null) {
    const theme = getThemeColors();
    const pxW = obj.width * camera.pxPerMeter;
    const pxH = obj.height * camera.pxPerMeter;
    const anchorX = override?.x ?? obj.x;
    const anchorY = override?.y ?? obj.y;
    const [left, bottom] = worldToScreen(anchorX, anchorY);
    const top = bottom - pxH;
    const cx = left + pxW / 2;
    const cy = top + pxH / 2;
    const isRadiator = obj.type === 'radiator';
    const color = obj.color || (isRadiator ? '#e6473c' : '#64aaf0');

    ctx.fillStyle = withAlpha(color, 0.28);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.fillRect(left, top, pxW, pxH);
    ctx.strokeRect(left, top, pxW, pxH);

    // name centered inside the box
    ctx.fillStyle = theme.label;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = Math.max(10, Math.min(14, pxW / 8));
    ctx.font = `600 ${fontSize}px sans-serif`;
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, pxW, pxH);
    ctx.clip();
    ctx.fillText(obj.name || '', cx, cy);
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // size label below the box
    ctx.fillStyle = isRadiator ? '#ffb3ad' : '#9fd0ff';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${obj.width.toFixed(2)} x ${obj.height.toFixed(2)} m`, cx, bottom + 12);
    ctx.textAlign = 'left';
  }

  function drawCircle(circle, override = null) {
    const theme = getThemeColors();
    const centerX = override?.x ?? circle.x;
    const centerY = override?.y ?? circle.y;
    const [cx, cy] = worldToScreen(centerX, centerY);
    const radiusPx = (circle.diameter / 2) * camera.pxPerMeter;
    const color = circle.color || '#36c4c5';

    ctx.fillStyle = withAlpha(color, 0.24);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = theme.label;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = Math.max(10, Math.min(14, radiusPx / 2.5));
    ctx.font = `600 ${fontSize}px sans-serif`;
    ctx.fillText(circle.name || '', cx, cy);
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    ctx.fillStyle = color;
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Ø ${circle.diameter.toFixed(2)} m`, cx, cy + radiusPx + 12);
    ctx.textAlign = 'left';
  }

  function drawOutlet(item, override = null) {
    const centerX = override?.x ?? item.x;
    const centerY = override?.y ?? item.y;
    const [cx, cy] = worldToScreen(centerX, centerY);
    const pxW = OUTLET_WIDTH * camera.pxPerMeter;
    const pxH = OUTLET_HEIGHT * camera.pxPerMeter;
    const left = cx - pxW / 2;
    const top = cy - pxH / 2;

    ctx.fillStyle = '#f2d24b';
    ctx.strokeStyle = '#8a6d1a';
    ctx.lineWidth = 1;
    ctx.fillRect(left, top, pxW, pxH);
    ctx.strokeRect(left, top, pxW, pxH);

    if (pxH > 10) {
      const dotR = Math.max(0.6, pxW * 0.16);
      ctx.fillStyle = '#3a2f08';
      ctx.beginPath();
      ctx.arc(cx, cy - pxH * 0.18, dotR, 0, Math.PI * 2);
      ctx.arc(cx, cy + pxH * 0.18, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---- Hit testing (for click-to-edit) ----
  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const lengthSq = dx * dx + dy * dy;
    let t = lengthSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lengthSq;
    t = Math.max(0, Math.min(1, t));
    const cx = x1 + t * dx, cy = y1 + t * dy;
    return Math.hypot(px - cx, py - cy);
  }

  function hitTestItems(sx, sy) {
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      if (item.type === 'object' || item.type === 'radiator') {
        const pxW = item.width * camera.pxPerMeter;
        const pxH = item.height * camera.pxPerMeter;
        const [left, bottom] = worldToScreen(item.x, item.y);
        if (sx >= left && sx <= left + pxW && sy >= bottom - pxH && sy <= bottom) {
          return item;
        }
      } else if (item.type === 'circle') {
        const [cx, cy] = worldToScreen(item.x, item.y);
        const radiusPx = (item.diameter / 2) * camera.pxPerMeter;
        if (Math.hypot(sx - cx, sy - cy) <= radiusPx) {
          return item;
        }
      } else if (item.type === 'outlet') {
        const [cx, cy] = worldToScreen(item.x, item.y);
        // click target is padded out to a minimum size since the real footprint is tiny
        const pxW = Math.max(OUTLET_WIDTH * camera.pxPerMeter, 16);
        const pxH = Math.max(OUTLET_HEIGHT * camera.pxPerMeter, 16);
        if (sx >= cx - pxW / 2 && sx <= cx + pxW / 2 && sy >= cy - pxH / 2 && sy <= cy + pxH / 2) {
          return item;
        }
      } else if (item.type === 'wall' || item.type === 'door') {
        const [x1, y1] = worldToScreen(item.x1, item.y1);
        const [x2, y2] = worldToScreen(item.x2, item.y2);
        if (distToSegment(sx, sy, x1, y1, x2, y2) <= 10) {
          return item;
        }
      }
    }
    return null;
  }

  function hitTestWallEndpoint(sx, sy) {
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      if (item.type !== 'wall' && item.type !== 'door') continue;
      const endpoints = [
        { x: item.x1, y: item.y1 },
        { x: item.x2, y: item.y2 },
      ];
      for (const endpoint of endpoints) {
        const [ex, ey] = worldToScreen(endpoint.x, endpoint.y);
        if (Math.hypot(sx - ex, sy - ey) <= 10) {
          return { item, x: endpoint.x, y: endpoint.y };
        }
      }
    }
    return null;
  }

  function normalizeAngleDeg(angle) {
    return ((angle % 360) + 360) % 360;
  }

  function nearestCardinalAngleDeg(angleDeg) {
    const normalized = normalizeAngleDeg(angleDeg);
    const cardinals = [0, 90, 180, 270];
    let best = cardinals[0];
    let bestDist = 360;
    cardinals.forEach((cardinal) => {
      const diff = Math.abs(normalized - cardinal);
      const wrapped = Math.min(diff, 360 - diff);
      if (wrapped < bestDist) {
        bestDist = wrapped;
        best = cardinal;
      }
    });
    return { angle: best, distance: bestDist };
  }

  function snapLineToCardinal(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = Math.hypot(dx, dy);
    if (length < 1e-6) return { x: x2, y: y2 };

    const angleDeg = normalizeAngleDeg((Math.atan2(dy, dx) * 180) / Math.PI);
    const closest = nearestCardinalAngleDeg(angleDeg);
    if (closest.distance > CARDINAL_SNAP_DEG) return { x: x2, y: y2 };

    if (closest.angle === 0) return { x: x1 + length, y: y1 };
    if (closest.angle === 90) return { x: x1, y: y1 + length };
    if (closest.angle === 180) return { x: x1 - length, y: y1 };
    return { x: x1, y: y1 - length };
  }

  function signedPolygonArea(points) {
    let sum = 0;
    for (let i = 0; i < points.length; i++) {
      const next = (i + 1) % points.length;
      sum += points[i].x * points[next].y - points[next].x * points[i].y;
    }
    return sum / 2;
  }

  function pointInPolygon(point, polygon) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const xi = polygon[i].x;
      const yi = polygon[i].y;
      const xj = polygon[j].x;
      const yj = polygon[j].y;
      const intersects = ((yi > point.y) !== (yj > point.y))
        && (point.x < ((xj - xi) * (point.y - yi)) / ((yj - yi) || 1e-12) + xi);
      if (intersects) inside = !inside;
    }
    return inside;
  }

  function buildClosedRoomPolygons() {
    const linearWalls = items.filter((item) => item.type === 'wall');
    if (!linearWalls.length) return [];

    const nodeByKey = new Map();
    const nodes = [];
    const undirectedEdges = [];
    const edgeKeys = new Set();

    function getNodeIndex(x, y) {
      const key = `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
      if (nodeByKey.has(key)) return nodeByKey.get(key);
      const index = nodes.length;
      nodes.push({ x, y, neighbors: new Set() });
      nodeByKey.set(key, index);
      return index;
    }

    linearWalls.forEach((wall) => {
      const a = getNodeIndex(wall.x1, wall.y1);
      const b = getNodeIndex(wall.x2, wall.y2);
      if (a === b) return;
      const edgeKey = a < b ? `${a}:${b}` : `${b}:${a}`;
      if (edgeKeys.has(edgeKey)) return;
      edgeKeys.add(edgeKey);
      nodes[a].neighbors.add(b);
      nodes[b].neighbors.add(a);
      undirectedEdges.push([a, b]);
    });

    if (!undirectedEdges.length) return [];

    const directedVisited = new Set();
    const polygons = [];
    const twoPi = Math.PI * 2;

    function walkFace(startU, startV) {
      const path = [startU];
      let u = startU;
      let v = startV;
      let guard = 0;
      const maxSteps = undirectedEdges.length * 4 + 20;

      while (guard < maxSteps) {
        guard++;
        path.push(v);
        directedVisited.add(`${u}:${v}`);

        const neighbors = [...nodes[v].neighbors].filter((n) => n !== u);
        if (!neighbors.length) return null;

        const baseAngle = Math.atan2(nodes[u].y - nodes[v].y, nodes[u].x - nodes[v].x);
        let nextNode = null;
        let bestDelta = Infinity;

        neighbors.forEach((candidate) => {
          const angle = Math.atan2(nodes[candidate].y - nodes[v].y, nodes[candidate].x - nodes[v].x);
          let delta = angle - baseAngle;
          delta = ((delta % twoPi) + twoPi) % twoPi;
          if (delta < bestDelta) {
            bestDelta = delta;
            nextNode = candidate;
          }
        });

        if (nextNode == null) return null;
        u = v;
        v = nextNode;
        if (u === startU && v === startV) break;
      }

      if (guard >= maxSteps) return null;
      if (path[path.length - 1] === path[0]) path.pop();
      if (path.length < 3) return null;

      const polygon = path.map((nodeIndex) => ({ x: nodes[nodeIndex].x, y: nodes[nodeIndex].y }));
      const area = signedPolygonArea(polygon);
      if (area <= 1e-6) return null;

      return {
        points: polygon,
        area,
      };
    }

    undirectedEdges.forEach(([a, b]) => {
      const forwardKey = `${a}:${b}`;
      if (!directedVisited.has(forwardKey)) {
        const face = walkFace(a, b);
        if (face) polygons.push(face);
      }
      const backwardKey = `${b}:${a}`;
      if (!directedVisited.has(backwardKey)) {
        const face = walkFace(b, a);
        if (face) polygons.push(face);
      }
    });

    return polygons;
  }

  function getRoomAreaAtPoint(point) {
    const rooms = buildClosedRoomPolygons();
    for (let i = 0; i < rooms.length; i++) {
      if (pointInPolygon(point, rooms[i].points)) {
        return rooms[i].area;
      }
    }
    return null;
  }

  function updateRoomAreaBadge() {
    if (!roomAreaBadge) return;
    if (!Number.isFinite(hoveredRoomAreaM2) || hoveredRoomAreaM2 <= 0) {
      roomAreaBadge.classList.add('hidden');
      return;
    }
    roomAreaBadge.textContent = `${t('roomPrefix')}: ${hoveredRoomAreaM2.toFixed(2)} m2`;
    roomAreaBadge.classList.remove('hidden');
  }

  function drawPendingMarker() {
    const [sx, sy] = worldToScreen(pendingPoint.x, pendingPoint.y);
    ctx.strokeStyle = '#4fd0e0';
    ctx.fillStyle = 'rgba(79,208,224,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // ---- HUD ----
  const zoomVal = document.getElementById('zoomVal');
  const camVal = document.getElementById('camVal');
  function updateHud() {
    zoomVal.textContent = camera.pxPerMeter.toFixed(0) + ' px/m';
    camVal.textContent = `${camera.x.toFixed(1)}, ${camera.y.toFixed(1)} m`;
  }

  // ---- Live mouse coordinate readout (bottom-left) ----
  const mouseCoord = document.getElementById('mouseCoord');
  const roomAreaBadge = document.getElementById('roomAreaBadge');
  const saveStatus = document.getElementById('saveStatus');
  const fileBtn = document.getElementById('fileBtn');
  const settingsBtn = document.getElementById('settingsBtn');
  const settingsMenu = document.getElementById('settingsMenu');
  const closeSettingsBtn = document.getElementById('closeSettingsBtn');
  const languageSelect = document.getElementById('languageSelect');
  const fileMenu = document.getElementById('fileMenu');
  const saveList = document.getElementById('saveList');
  const exportCodeForm = document.getElementById('exportCodeForm');
  const exportCodeOutput = document.getElementById('exportCodeOutput');
  const importCodeForm = document.getElementById('importCodeForm');
  const importCodeInput = document.getElementById('importCodeInput');
  const importCodeError = document.getElementById('importCodeError');
  const objColorSelect = document.getElementById('objColor');
  const circleColorSelect = document.getElementById('circleColor');
  const themeToggleBtn = document.getElementById('themeToggleBtn');

  function refreshLocalizedUiText() {
    document.documentElement.lang = currentLanguage;
    document.title = t('appTitle');
    document.getElementById('hudTitle').textContent = t('appTitle');
    fileBtn.textContent = t('file');
    fileBtn.title = t('fileMenuButtonTitle');
    settingsBtn.title = t('settings');
    settingsBtn.setAttribute('aria-label', t('settings'));
    document.getElementById('undoBtn').title = t('undoTitle');
    document.getElementById('redoBtn').title = t('redoTitle');
    document.getElementById('hudCollapseBtn').title = t('togglePanelTitle');
    document.getElementById('itemListCollapseBtn').title = t('togglePanelTitle');

    document.getElementById('zoomLabel').textContent = t('zoomLabel');
    document.getElementById('cameraLabel').textContent = t('cameraLabel');
    document.getElementById('helpMoveLine').innerHTML = t('helpMove');
    document.getElementById('helpZoomLine').innerHTML = t('helpZoom');
    document.getElementById('helpAddLine').textContent = t('helpAdd');
    document.getElementById('helpEditLine').textContent = t('helpEdit');
    document.getElementById('snapLabelText').textContent = t('snapToGrid');
    document.getElementById('clearBtn').textContent = t('clearAll');

    document.getElementById('itemListTitle').textContent = t('itemListTitle');
    document.getElementById('wallHeading').textContent = t('walls');
    document.getElementById('doorHeading').textContent = t('doors');
    document.getElementById('objectHeading').textContent = t('objects');
    document.getElementById('radiatorHeading').textContent = t('radiators');
    document.getElementById('circleHeading').textContent = t('circles');
    document.getElementById('outletHeading').textContent = t('outlets');

    document.getElementById('settingsTitle').textContent = t('settingsTitle');
    document.getElementById('settingsThemeLabel').textContent = t('settingsThemeLabel');
    document.getElementById('settingsLanguageLabel').textContent = t('settingsLanguageLabel');
    languageSelect.querySelector('option[value="no"]').textContent = t('languageNo');
    languageSelect.querySelector('option[value="en"]').textContent = t('languageEn');
    closeSettingsBtn.textContent = t('close');

    document.getElementById('chooserTitle').textContent = t('chooserTitle');
    document.getElementById('chooseWallBtn').textContent = t('chooseWall');
    document.getElementById('chooseDoorBtn').textContent = t('chooseDoor');
    document.getElementById('chooseObjectBtn').textContent = t('chooseObject');
    document.getElementById('chooseRadiatorBtn').textContent = t('chooseRadiator');
    document.getElementById('chooseCircleBtn').textContent = t('chooseCircle');
    document.getElementById('chooseOutletBtn').textContent = t('chooseOutlet');
    document.getElementById('cancelChooserBtn').textContent = t('cancel');

    document.getElementById('fileMenuTitle').textContent = t('fileMenuTitle');
    document.getElementById('newFileBtn').textContent = t('newFile');
    document.getElementById('saveFileBtn').textContent = t('save');
    document.getElementById('saveAsBtn').textContent = t('saveAs');
    document.getElementById('exportCodeBtn').textContent = t('exportCode');
    document.getElementById('importCodeBtn').textContent = t('importCode');
    document.getElementById('savedFilesTitle').textContent = t('savedFiles');
    document.getElementById('closeFileMenuBtn').textContent = t('close');

    document.getElementById('exportTitle').textContent = t('exportTitle');
    document.getElementById('exportCodeLabel').textContent = t('exportCodeLabel');
    document.getElementById('copyExportCodeBtn').textContent = t('copyCode');
    document.getElementById('closeExportCodeBtn').textContent = t('close');

    document.getElementById('importTitle').textContent = t('importTitle');
    document.getElementById('importCodeLabel').textContent = t('importCodeLabel');
    importCodeInput.placeholder = t('importPlaceholder');
    document.getElementById('generateImportBtn').textContent = t('generate');
    document.getElementById('cancelImportCodeBtn').textContent = t('cancel');

    document.getElementById('wallLabelX').textContent = 'X (m)';
    document.getElementById('wallLabelY').textContent = 'Y (m)';
    document.getElementById('wallDirLabel').textContent = t('wallDirLabel');
    document.getElementById('wallDirHint').innerHTML = t('wallDirHint').replace(/   /g, ' &nbsp; ');
    document.getElementById('dirBtnRight').textContent = t('dirRight');
    document.getElementById('dirBtnUp').textContent = t('dirUp');
    document.getElementById('dirBtnLeft').textContent = t('dirLeft');
    document.getElementById('dirBtnDown').textContent = t('dirDown');
    document.getElementById('wallLenLabel').textContent = t('wallLenLabel');
    document.getElementById('cancelWallBtn').textContent = t('cancel');
    document.getElementById('moveWallBtn').textContent = t('move');

    document.getElementById('objLabelX').textContent = 'X (m)';
    document.getElementById('objLabelY').textContent = 'Y (m)';
    document.getElementById('objHint').textContent = t('objHint');
    document.getElementById('objWidthLabel').textContent = t('widthLabel');
    document.getElementById('objHeightLabel').textContent = t('heightLabel');
    document.getElementById('objNameLabel').textContent = t('nameLabel');
    document.getElementById('objColorLabel').textContent = t('colorLabel');
    document.getElementById('cancelObjectBtn').textContent = t('cancel');
    document.getElementById('moveObjectBtn').textContent = t('move');

    document.getElementById('circleLabelX').textContent = 'X (m)';
    document.getElementById('circleLabelY').textContent = 'Y (m)';
    document.getElementById('circleDiameterLabel').textContent = t('diameterLabel');
    document.getElementById('circleNameLabel').textContent = t('nameLabel');
    document.getElementById('circleColorLabel').textContent = t('colorLabel');
    document.getElementById('cancelCircleBtn').textContent = t('cancel');
    document.getElementById('moveCircleBtn').textContent = t('move');

    document.getElementById('outletLabelX').textContent = 'X (m)';
    document.getElementById('outletLabelY').textContent = 'Y (m)';
    document.getElementById('outletFixedHint').textContent = t('outletFixedHint');
    document.getElementById('cancelOutletBtn').textContent = t('cancel');
    document.getElementById('moveOutletBtn').textContent = t('move');

    refreshOpenFormLanguage();

    applyTheme(themeMode);
    refreshSaveList();
    renderLists();
    updateRoomAreaBadge();
  }

  function refreshOpenFormLanguage() {
    if (!wallForm.classList.contains('hidden')) {
      if (editingItemId) {
        const item = items.find((it) => it.id === editingItemId);
        const isDoor = item && item.type === 'door';
        document.getElementById('wallFormTitle').textContent = isDoor ? t('doorEdit') : t('wallEdit');
        document.getElementById('addWallBtn').textContent = t('wallSaveChanges');
        document.getElementById('deleteWallBtn').textContent = isDoor ? t('doorDelete') : t('wallDelete');
      } else {
        const isDoor = currentLinearType === 'door';
        document.getElementById('wallFormTitle').textContent = isDoor ? t('doorNew') : t('wallNew');
        document.getElementById('addWallBtn').textContent = isDoor ? t('doorAdd') : t('wallAdd');
      }
    }

    if (!objectForm.classList.contains('hidden')) {
      if (editingItemId) {
        const item = items.find((it) => it.id === editingItemId);
        const isRadiator = item && item.type === 'radiator';
        document.getElementById('objectFormTitle').textContent = isRadiator ? t('radiatorEdit') : t('objectEdit');
        document.getElementById('addObjectBtn').textContent = t('wallSaveChanges');
        document.getElementById('deleteObjectBtn').textContent = isRadiator ? t('radiatorDelete') : t('objectDelete');
      } else {
        const isRadiator = pendingObjectType === 'radiator';
        document.getElementById('objectFormTitle').textContent = isRadiator ? t('radiatorNew') : t('objectNew');
        document.getElementById('addObjectBtn').textContent = isRadiator ? t('radiatorAdd') : t('objectAdd');
      }
    }

    if (!circleForm.classList.contains('hidden')) {
      document.getElementById('circleFormTitle').textContent = editingItemId ? t('circleEdit') : t('circleNew');
      document.getElementById('addCircleBtn').textContent = editingItemId ? t('wallSaveChanges') : t('circleAdd');
      document.getElementById('deleteCircleBtn').textContent = t('circleDelete');
    }

    if (!outletForm.classList.contains('hidden')) {
      document.getElementById('outletFormTitle').textContent = editingItemId ? t('outletEdit') : t('outletNew');
      document.getElementById('addOutletBtn').textContent = editingItemId ? t('wallSaveChanges') : t('outletAdd');
      document.getElementById('deleteOutletBtn').textContent = t('outletDelete');
    }
  }

  function applyLanguage(nextLanguage) {
    currentLanguage = nextLanguage === 'en' ? 'en' : 'no';
    localStorage.setItem(LANGUAGE_STORAGE_KEY, currentLanguage);
    if (languageSelect.value !== currentLanguage) languageSelect.value = currentLanguage;
    refreshLocalizedUiText();
  }

  function populateColorSelect(palette) {
    palette.innerHTML = '';
    COLOR_OPTIONS.forEach((color, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'colorSwatch';
      button.dataset.value = color.value;
      button.title = color.name;
      button.setAttribute('aria-label', color.name);
      button.style.background = color.value;
      if (index === 0) button.classList.add('active');
      button.addEventListener('click', () => setPaletteValue(palette, color.value));
      palette.appendChild(button);
    });
    if (!palette.dataset.value) setPaletteValue(palette, COLOR_OPTIONS[0].value);
  }
  populateColorSelect(objColorSelect);
  populateColorSelect(circleColorSelect);
  languageSelect.value = currentLanguage;
  applyTheme(themeMode);
  refreshHistoryButtons();

  function showSaveStatus(message) {
    saveStatus.textContent = message;
    saveStatus.classList.remove('hidden');
    window.clearTimeout(showSaveStatus._timer);
    showSaveStatus._timer = window.setTimeout(() => {
      saveStatus.classList.add('hidden');
    }, 2200);
  }

  function buildProjectState() {
    return {
      schemaVersion: PROJECT_SCHEMA_VERSION,
      camera: { ...camera },
      items: items.map((item) => ({ ...item })),
      nextId,
    };
  }

  function normalizeLoadedItem(item, schemaVersion) {
    const normalized = { ...item };
    if ((schemaVersion || 1) < PROJECT_SCHEMA_VERSION && (normalized.type === 'object' || normalized.type === 'radiator')) {
      normalized.x = (normalized.x ?? 0) - (normalized.width ?? 1) / 2;
      normalized.y = (normalized.y ?? 0) - (normalized.height ?? 1) / 2;
    }
    return normalized;
  }

  function applyProjectState(state) {
    camera.x = state.camera?.x ?? 0;
    camera.y = state.camera?.y ?? 0;
    camera.pxPerMeter = state.camera?.pxPerMeter ?? 60;
    items = Array.isArray(state.items) ? state.items.map((item) => normalizeLoadedItem(item, state.schemaVersion)) : [];
    nextId = state.nextId || (items.reduce((maxId, item) => Math.max(maxId, item.id || 0), 0) + 1);
    renderLists();
    draw();
    updateHud();
    refreshHistoryButtons();
  }

  function encodeDesignState(state) {
    const json = JSON.stringify(state);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });
    return btoa(binary);
  }

  function decodeDesignState(code) {
    const binary = atob(code.replace(/\s+/g, ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json);
  }

  function storageKeyFor(name) {
    return `${SAVE_STORAGE_PREFIX}${name}`;
  }

  function listSavedProjectNames() {
    const names = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(SAVE_STORAGE_PREFIX)) {
        names.push(key.slice(SAVE_STORAGE_PREFIX.length));
      }
    }
    return names.sort((a, b) => a.localeCompare(b, 'no'));
  }

  function refreshSaveList() {
    const names = listSavedProjectNames();
    saveList.innerHTML = '';
    if (!names.length) {
      const empty = document.createElement('div');
      empty.className = 'dirHint';
      empty.textContent = t('noSavedFiles');
      saveList.appendChild(empty);
      return;
    }
    names.forEach((name) => {
      const row = document.createElement('div');
      row.className = 'saveRow';
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      button.addEventListener('click', () => loadProject(name));
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.textContent = t('copy');
      copy.className = 'saveCopyBtn';
      copy.addEventListener('click', (e) => {
        e.stopPropagation();
        copySavedProject(name);
      });
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = t('delete');
      del.className = 'saveDeleteBtn';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteSavedProject(name);
      });
      row.appendChild(button);
      row.appendChild(copy);
      row.appendChild(del);
      saveList.appendChild(row);
    });
  }

  function copySavedProject(name) {
    const raw = localStorage.getItem(storageKeyFor(name));
    if (!raw) return;
    const newName = promptForSaveName(`${name} kopi`);
    if (!newName || newName === name) return;
    try {
      const state = JSON.parse(raw);
      const copiedState = JSON.parse(JSON.stringify(state));
      localStorage.setItem(storageKeyFor(newName), JSON.stringify(copiedState));
      refreshSaveList();
      loadProject(newName);
      showSaveStatus(t('copiedTo', { name: newName }));
    } catch (error) {
      showSaveStatus(t('copyFailed', { name }));
    }
  }

  function deleteSavedProject(name) {
    if (!confirm(t('deleteSaveConfirm', { name }))) return;
    localStorage.removeItem(storageKeyFor(name));
    if (currentSaveName === name) {
      currentSaveName = '';
      localStorage.removeItem(LAST_PROJECT_KEY);
      localStorage.removeItem(LAST_SAVE_KEY);
    }
    refreshSaveList();
    showSaveStatus(t('deleted', { name }));
  }

  function saveProject(name) {
    const resolvedName = (name || currentSaveName || '').trim();
    if (!resolvedName) return false;
    const payload = buildProjectState();
    localStorage.setItem(storageKeyFor(resolvedName), JSON.stringify(payload));
    localStorage.setItem(LAST_SAVE_KEY, resolvedName);
    localStorage.setItem(LAST_PROJECT_KEY, resolvedName);
    currentSaveName = resolvedName;
    refreshSaveList();
    showSaveStatus(t('saved', { name: resolvedName }));
    return true;
  }

  function promptForSaveName(defaultValue = currentSaveName || t('newFile')) {
    const name = prompt(t('savePrompt'), defaultValue);
    return name ? name.trim() : '';
  }

  function loadProject(name) {
    const raw = localStorage.getItem(storageKeyFor(name));
    if (!raw) return;
    try {
      const state = JSON.parse(raw);
      currentSaveName = name;
      closeEverything();
      applyProjectState(state);
      resetHistory();
      localStorage.setItem(LAST_PROJECT_KEY, name);
      hideAllPopups();
      showSaveStatus(t('opened', { name }));
    } catch (error) {
      showSaveStatus(t('openFailed', { name }));
    }
  }

  function newProject() {
    items = [];
    nextId = 1;
    currentSaveName = '';
    camera.x = 0;
    camera.y = 0;
    camera.pxPerMeter = 60;
    pendingPoint = null;
    editingItemId = null;
    movingItemState = null;
    wallDraftState = null;
    resetHistory();
    renderLists();
    draw();
    updateHud();
    hideAllPopups();
    localStorage.removeItem(LAST_PROJECT_KEY);
    showSaveStatus(t('newProjectCreated'));
  }

  function initializeProjectMenu() {
    refreshSaveList();
    const lastProject = localStorage.getItem(LAST_PROJECT_KEY);
    if (lastProject && localStorage.getItem(storageKeyFor(lastProject))) {
      loadProject(lastProject);
    } else {
      renderLists();
      draw();
      updateHud();
    }
  }

  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const [wx, wy] = screenToWorld(sx, sy);
    lastMouseWorld = { x: snap(wx), y: snap(wy) };
    mouseCoord.textContent = `X: ${wx.toFixed(2)} m    Y: ${wy.toFixed(2)} m`;
    hoveredRoomAreaM2 = getRoomAreaAtPoint({ x: wx, y: wy });
    updateRoomAreaBadge();

    if (wallDraftState) {
      const endpointHit = hitTestWallEndpoint(sx, sy);
      let snapped = endpointHit || { x: snap(wx), y: snap(wy) };
      if (!endpointHit) {
        snapped = snapLineToCardinal(wallDraftState.x1, wallDraftState.y1, snapped.x, snapped.y);
      }
      wallDraftState.x2 = snapped.x;
      wallDraftState.y2 = snapped.y;
      canvas.style.cursor = 'crosshair';
      return;
    }

    if (movingItemState) {
      hoveredObjectId = null;
      movingItemState.previewX = lastMouseWorld.x;
      movingItemState.previewY = lastMouseWorld.y;
      canvas.style.cursor = 'grabbing';
      return;
    }
    const hit = hitTestWallEndpoint(sx, sy) || hitTestItems(sx, sy);
    hoveredObjectId = hit && hit.type === 'object' ? hit.id : null;
    canvas.style.cursor = hit ? 'pointer' : 'crosshair';
  });

  canvas.addEventListener('mouseleave', () => {
    hoveredObjectId = null;
    hoveredRoomAreaM2 = null;
    updateRoomAreaBadge();
    if (!movingItemState && !wallDraftState) canvas.style.cursor = 'crosshair';
  });

  // ---- Item list panel ----
  const wallItemsEl = document.getElementById('wallItems');
  const wallCountEl = document.getElementById('wallCount');
  const objectItemsEl = document.getElementById('objectItems');
  const objectCountEl = document.getElementById('objectCount');
  const radiatorItemsEl = document.getElementById('radiatorItems');
  const radiatorCountEl = document.getElementById('radiatorCount');
  const circleItemsEl = document.getElementById('circleItems');
  const circleCountEl = document.getElementById('circleCount');
  const outletItemsEl = document.getElementById('outletItems');
  const outletCountEl = document.getElementById('outletCount');

  function removeItem(id) {
    recordHistorySnapshot();
    items = items.filter((it) => it.id !== id);
    renderLists();
  }

  function renderLists() {
    const walls = items.filter((it) => it.type === 'wall');
    const doors = items.filter((it) => it.type === 'door');
    const objects = items.filter((it) => it.type === 'object');
    const radiators = items.filter((it) => it.type === 'radiator');
    const circles = items.filter((it) => it.type === 'circle');
    const outlets = items.filter((it) => it.type === 'outlet');

    wallCountEl.textContent = `(${walls.length})`;
    wallItemsEl.innerHTML = '';
    walls.forEach((wall, i) => {
      const len = Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1);
      const div = document.createElement('div');
      div.className = 'wallItem';
      const label = document.createElement('span');
      label.textContent = `#${i + 1} — ${len.toFixed(2)} m`;
      const del = document.createElement('button');
      del.textContent = t('delete');
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        removeItem(wall.id);
      });
      div.addEventListener('click', (e) => openEditForm(wall, e.clientX, e.clientY));
      div.appendChild(label);
      div.appendChild(del);
      wallItemsEl.appendChild(div);
    });

    const doorItemsEl = document.getElementById('doorItems');
    const doorCountEl = document.getElementById('doorCount');
    doorCountEl.textContent = `(${doors.length})`;
    doorItemsEl.innerHTML = '';
    doors.forEach((door, i) => {
      const len = Math.hypot(door.x2 - door.x1, door.y2 - door.y1);
      const div = document.createElement('div');
      div.className = 'doorItem';
      const label = document.createElement('span');
      label.textContent = `#${i + 1} — ${len.toFixed(2)} m`;
      const del = document.createElement('button');
      del.textContent = t('delete');
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        removeItem(door.id);
      });
      div.addEventListener('click', (e) => openEditForm(door, e.clientX, e.clientY));
      div.appendChild(label);
      div.appendChild(del);
      doorItemsEl.appendChild(div);
    });

    objectCountEl.textContent = `(${objects.length})`;
    objectItemsEl.innerHTML = '';
    objects.forEach((obj) => {
      const div = document.createElement('div');
      div.className = 'objectItem';
      const label = document.createElement('span');
      label.textContent = `${obj.name || t('noName')} — ${obj.width.toFixed(2)}x${obj.height.toFixed(2)} m`;
      const del = document.createElement('button');
      del.textContent = t('delete');
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        removeItem(obj.id);
      });
      div.addEventListener('click', (e) => openEditForm(obj, e.clientX, e.clientY));
      div.appendChild(label);
      div.appendChild(del);
      objectItemsEl.appendChild(div);
    });

    radiatorCountEl.textContent = `(${radiators.length})`;
    radiatorItemsEl.innerHTML = '';
    radiators.forEach((rad) => {
      const div = document.createElement('div');
      div.className = 'radiatorItem';
      const label = document.createElement('span');
      label.textContent = `${rad.name || t('noName')} — ${rad.width.toFixed(2)}x${rad.height.toFixed(2)} m`;
      const del = document.createElement('button');
      del.textContent = t('delete');
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        removeItem(rad.id);
      });
      div.addEventListener('click', (e) => openEditForm(rad, e.clientX, e.clientY));
      div.appendChild(label);
      div.appendChild(del);
      radiatorItemsEl.appendChild(div);
    });

    circleCountEl.textContent = `(${circles.length})`;
    circleItemsEl.innerHTML = '';
    circles.forEach((circle, i) => {
      const div = document.createElement('div');
      div.className = 'circleItem';
      const label = document.createElement('span');
      label.textContent = `#${i + 1} — Ø ${circle.diameter.toFixed(2)} m`;
      const del = document.createElement('button');
      del.textContent = t('delete');
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        removeItem(circle.id);
      });
      div.addEventListener('click', (e) => openEditForm(circle, e.clientX, e.clientY));
      div.appendChild(label);
      div.appendChild(del);
      circleItemsEl.appendChild(div);
    });

    outletCountEl.textContent = `(${outlets.length})`;
    outletItemsEl.innerHTML = '';
    outlets.forEach((outlet, i) => {
      const div = document.createElement('div');
      div.className = 'outletItem';
      const label = document.createElement('span');
      label.textContent = `#${i + 1} — (${outlet.x.toFixed(2)}, ${outlet.y.toFixed(2)}) m`;
      const del = document.createElement('button');
      del.textContent = t('delete');
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        removeItem(outlet.id);
      });
      div.addEventListener('click', (e) => openEditForm(outlet, e.clientX, e.clientY));
      div.appendChild(label);
      div.appendChild(del);
      outletItemsEl.appendChild(div);
    });
  }

  // ---- Snapping ----
  const snapToggle = document.getElementById('snapToggle');
  function snap(v) {
    if (!snapToggle.checked) return v;
    return Math.round(v * 10) / 10; // nearest 0.1 m
  }

  // ---- Popups ----
  const typeChooser = document.getElementById('typeChooser');
  const wallForm = document.getElementById('wallForm');
  const objectForm = document.getElementById('objectForm');
  const circleForm = document.getElementById('circleForm');
  const outletForm = document.getElementById('outletForm');
  const allPopups = [typeChooser, fileMenu, settingsMenu, exportCodeForm, importCodeForm, wallForm, objectForm, circleForm, outletForm];

  function positionPopup(popup, clientX, clientY) {
    popup.classList.remove('hidden');
    const rect = popup.getBoundingClientRect();
    const width = rect.width || 260;
    const height = rect.height || 200;
    let left = clientX + 16;
    let top = clientY + 16;
    if (left + width > window.innerWidth) left = clientX - width - 16;
    if (top + height > window.innerHeight) top = clientY - height - 16;
    popup.style.left = Math.max(8, left) + 'px';
    popup.style.top = Math.max(8, top) + 'px';
  }

  function hideAllPopups() {
    allPopups.forEach((p) => p.classList.add('hidden'));
  }

  function closeEverything() {
    hideAllPopups();
    pendingPoint = null;
    editingItemId = null;
    movingItemState = null;
    wallDraftState = null;
    hoveredRoomAreaM2 = null;
    updateRoomAreaBadge();
  }

  function startWallDraft(point, type = 'wall') {
    wallDraftState = {
      type,
      x1: point.x,
      y1: point.y,
      x2: point.x,
      y2: point.y,
    };
    pendingPoint = null;
    editingItemId = null;
    hideAllPopups();
    canvas.style.cursor = 'crosshair';
  }

  function commitWallDraft() {
    if (!wallDraftState) return;
    const length = Math.hypot(wallDraftState.x2 - wallDraftState.x1, wallDraftState.y2 - wallDraftState.y1);
    if (length > 0) {
      recordHistorySnapshot();
      items.push({
        id: nextId++,
        type: wallDraftState.type,
        x1: wallDraftState.x1,
        y1: wallDraftState.y1,
        x2: wallDraftState.x2,
        y2: wallDraftState.y2,
      });
      renderLists();
    }
    closeEverything();
  }

  function startMoveMode(item) {
    const centerX = item.type === 'wall' || item.type === 'door' ? (item.x1 + item.x2) / 2 : item.x;
    const centerY = item.type === 'wall' || item.type === 'door' ? (item.y1 + item.y2) / 2 : item.y;
    movingItemState = {
      id: item.id,
      type: item.type,
      halfDx: item.type === 'wall' || item.type === 'door' ? (item.x2 - item.x1) / 2 : 0,
      halfDy: item.type === 'wall' || item.type === 'door' ? (item.y2 - item.y1) / 2 : 0,
      previewX: Number.isFinite(lastMouseWorld.x) ? lastMouseWorld.x : centerX,
      previewY: Number.isFinite(lastMouseWorld.y) ? lastMouseWorld.y : centerY,
    };
    pendingPoint = null;
    hideAllPopups();
    canvas.style.cursor = 'grabbing';
  }

  function commitMoveMode() {
    if (!movingItemState) return;
    const item = items.find((it) => it.id === movingItemState.id);
    if (!item) {
      closeEverything();
      return;
    }

    recordHistorySnapshot();

    if (item.type === 'wall' || item.type === 'door') {
      Object.assign(item, {
        x1: movingItemState.previewX - movingItemState.halfDx,
        y1: movingItemState.previewY - movingItemState.halfDy,
        x2: movingItemState.previewX + movingItemState.halfDx,
        y2: movingItemState.previewY + movingItemState.halfDy,
      });
    } else {
      Object.assign(item, { x: movingItemState.previewX, y: movingItemState.previewY });
    }

    movingItemState = null;
    renderLists();
    draw();
    updateHud();
    canvas.style.cursor = 'crosshair';
  }

  function openEditForm(item, clientX, clientY) {
    editingItemId = item.id;
    hideAllPopups();
    if (item.type === 'wall' || item.type === 'door') {
      currentLinearType = item.type;
      const dx = item.x2 - item.x1;
      const dy = item.y2 - item.y1;
      const length = Math.hypot(dx, dy);
      let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      angle = ((angle % 360) + 360) % 360;
      document.getElementById('wallX').value = item.x1.toFixed(2);
      document.getElementById('wallY').value = item.y1.toFixed(2);
      document.getElementById('dirInput').value = Math.round(angle);
      document.getElementById('lenInput').value = length.toFixed(2);
      document.getElementById('wallFormTitle').textContent = item.type === 'door' ? t('doorEdit') : t('wallEdit');
      document.getElementById('addWallBtn').textContent = t('wallSaveChanges');
      document.getElementById('moveWallBtn').classList.remove('hidden');
      document.getElementById('deleteWallBtn').textContent = item.type === 'door' ? t('doorDelete') : t('wallDelete');
      document.getElementById('deleteWallBtn').classList.remove('hidden');
      positionPopup(wallForm, clientX, clientY);
    } else if (item.type === 'outlet') {
      document.getElementById('outletX').value = item.x.toFixed(2);
      document.getElementById('outletY').value = item.y.toFixed(2);
      document.getElementById('outletFormTitle').textContent = t('outletEdit');
      document.getElementById('addOutletBtn').textContent = t('wallSaveChanges');
      document.getElementById('moveOutletBtn').classList.remove('hidden');
      document.getElementById('deleteOutletBtn').textContent = t('outletDelete');
      document.getElementById('deleteOutletBtn').classList.remove('hidden');
      positionPopup(outletForm, clientX, clientY);
    } else if (item.type === 'circle') {
      pendingShapeType = 'circle';
      document.getElementById('circleX').value = item.x.toFixed(2);
      document.getElementById('circleY').value = item.y.toFixed(2);
      document.getElementById('circleDiameter').value = item.diameter.toFixed(2);
      document.getElementById('circleName').value = item.name || '';
      setPaletteValue(circleColorSelect, item.color || COLOR_OPTIONS[0].value);
      document.getElementById('circleFormTitle').textContent = t('circleEdit');
      document.getElementById('addCircleBtn').textContent = t('wallSaveChanges');
      document.getElementById('moveCircleBtn').classList.remove('hidden');
      document.getElementById('deleteCircleBtn').textContent = t('circleDelete');
      document.getElementById('deleteCircleBtn').classList.remove('hidden');
      positionPopup(circleForm, clientX, clientY);
    } else {
      // object or radiator share the same form
      pendingObjectType = item.type;
      document.getElementById('objX').value = item.x.toFixed(2);
      document.getElementById('objY').value = item.y.toFixed(2);
      document.getElementById('objWidth').value = item.width.toFixed(2);
      document.getElementById('objHeight').value = item.height.toFixed(2);
      document.getElementById('objName').value = item.name || '';
      setPaletteValue(objColorSelect, item.color || COLOR_OPTIONS[0].value);
      document.getElementById('objectFormTitle').textContent = item.type === 'radiator' ? t('radiatorEdit') : t('objectEdit');
      document.getElementById('addObjectBtn').textContent = t('wallSaveChanges');
      document.getElementById('moveObjectBtn').classList.remove('hidden');
      document.getElementById('deleteObjectBtn').textContent = item.type === 'radiator' ? t('radiatorDelete') : t('objectDelete');
      document.getElementById('deleteObjectBtn').classList.remove('hidden');
      positionPopup(objectForm, clientX, clientY);
    }
  }

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (wallDraftState) {
      const [wx, wy] = screenToWorld(sx, sy);
      const endpointHit = hitTestWallEndpoint(sx, sy);
      let snapped = endpointHit || { x: snap(wx), y: snap(wy) };
      if (!endpointHit) {
        snapped = snapLineToCardinal(wallDraftState.x1, wallDraftState.y1, snapped.x, snapped.y);
      }
      wallDraftState.x2 = snapped.x;
      wallDraftState.y2 = snapped.y;
      commitWallDraft();
      return;
    }

    if (movingItemState) {
      commitMoveMode();
      return;
    }

    if (!fileMenu.classList.contains('hidden')) {
      hideAllPopups();
    }

    const endpointHit = hitTestWallEndpoint(sx, sy);
    if (endpointHit) {
      startWallDraft(endpointHit, 'wall');
      return;
    }

    const hit = hitTestItems(sx, sy);
    if (hit) {
      openEditForm(hit, e.clientX, e.clientY);
      return;
    }

    const [wx, wy] = screenToWorld(sx, sy);
    pendingPoint = { x: snap(wx), y: snap(wy) };
    lastClickClient = { x: e.clientX, y: e.clientY };
    editingItemId = null;
    hideAllPopups();
    positionPopup(typeChooser, e.clientX, e.clientY);
  });

  document.getElementById('chooseWallBtn').addEventListener('click', () => {
    editingItemId = null;
    currentLinearType = 'wall';
    hideAllPopups();
    document.getElementById('wallX').value = pendingPoint.x.toFixed(2);
    document.getElementById('wallY').value = pendingPoint.y.toFixed(2);
    document.getElementById('dirInput').value = 0;
    document.getElementById('lenInput').value = 1;
    document.getElementById('wallFormTitle').textContent = t('wallNew');
    document.getElementById('addWallBtn').textContent = t('wallAdd');
    document.getElementById('moveWallBtn').classList.add('hidden');
    document.getElementById('deleteWallBtn').classList.add('hidden');
    positionPopup(wallForm, lastClickClient.x, lastClickClient.y);
    document.getElementById('dirInput').focus();
  });

  document.getElementById('chooseDoorBtn').addEventListener('click', () => {
    editingItemId = null;
    currentLinearType = 'door';
    hideAllPopups();
    document.getElementById('wallX').value = pendingPoint.x.toFixed(2);
    document.getElementById('wallY').value = pendingPoint.y.toFixed(2);
    document.getElementById('dirInput').value = 0;
    document.getElementById('lenInput').value = 0.9;
    document.getElementById('wallFormTitle').textContent = t('doorNew');
    document.getElementById('addWallBtn').textContent = t('doorAdd');
    document.getElementById('moveWallBtn').classList.add('hidden');
    document.getElementById('deleteWallBtn').classList.add('hidden');
    positionPopup(wallForm, lastClickClient.x, lastClickClient.y);
    document.getElementById('dirInput').focus();
  });

  document.getElementById('chooseObjectBtn').addEventListener('click', () => {
    editingItemId = null;
    pendingObjectType = 'object';
    hideAllPopups();
    document.getElementById('objX').value = pendingPoint.x.toFixed(2);
    document.getElementById('objY').value = pendingPoint.y.toFixed(2);
    document.getElementById('objWidth').value = 1;
    document.getElementById('objHeight').value = 1;
    const nameInput = document.getElementById('objName');
    nameInput.value = t('sofaDefault');
    setPaletteValue(objColorSelect, COLOR_OPTIONS[0].value);
    document.getElementById('objectFormTitle').textContent = t('objectNew');
    document.getElementById('addObjectBtn').textContent = t('objectAdd');
    document.getElementById('moveObjectBtn').classList.add('hidden');
    document.getElementById('deleteObjectBtn').classList.add('hidden');
    positionPopup(objectForm, lastClickClient.x, lastClickClient.y);
    nameInput.focus();
    nameInput.select();
  });

  document.getElementById('chooseRadiatorBtn').addEventListener('click', () => {
    editingItemId = null;
    pendingObjectType = 'radiator';
    hideAllPopups();
    document.getElementById('objX').value = pendingPoint.x.toFixed(2);
    document.getElementById('objY').value = pendingPoint.y.toFixed(2);
    document.getElementById('objWidth').value = 1;
    document.getElementById('objHeight').value = 0.15;
    const nameInput = document.getElementById('objName');
    nameInput.value = t('radiatorDefault');
    setPaletteValue(objColorSelect, COLOR_OPTIONS[1].value);
    document.getElementById('objectFormTitle').textContent = t('radiatorNew');
    document.getElementById('addObjectBtn').textContent = t('radiatorAdd');
    document.getElementById('moveObjectBtn').classList.add('hidden');
    document.getElementById('deleteObjectBtn').classList.add('hidden');
    positionPopup(objectForm, lastClickClient.x, lastClickClient.y);
    nameInput.focus();
    nameInput.select();
  });

  document.getElementById('chooseCircleBtn').addEventListener('click', () => {
    editingItemId = null;
    pendingShapeType = 'circle';
    hideAllPopups();
    document.getElementById('circleX').value = pendingPoint.x.toFixed(2);
    document.getElementById('circleY').value = pendingPoint.y.toFixed(2);
    document.getElementById('circleDiameter').value = 1;
    const nameInput = document.getElementById('circleName');
    nameInput.value = t('circleDefault');
    setPaletteValue(circleColorSelect, COLOR_OPTIONS[7].value);
    document.getElementById('circleFormTitle').textContent = t('circleNew');
    document.getElementById('addCircleBtn').textContent = t('circleAdd');
    document.getElementById('moveCircleBtn').classList.add('hidden');
    document.getElementById('deleteCircleBtn').classList.add('hidden');
    positionPopup(circleForm, lastClickClient.x, lastClickClient.y);
    nameInput.focus();
    nameInput.select();
  });

  document.getElementById('chooseOutletBtn').addEventListener('click', () => {
    editingItemId = null;
    hideAllPopups();
    document.getElementById('outletX').value = pendingPoint.x.toFixed(2);
    document.getElementById('outletY').value = pendingPoint.y.toFixed(2);
    document.getElementById('outletFormTitle').textContent = t('outletNew');
    document.getElementById('addOutletBtn').textContent = t('outletAdd');
    document.getElementById('moveOutletBtn').classList.add('hidden');
    document.getElementById('deleteOutletBtn').classList.add('hidden');
    positionPopup(outletForm, lastClickClient.x, lastClickClient.y);
  });

  document.getElementById('cancelChooserBtn').addEventListener('click', closeEverything);
  document.getElementById('cancelWallBtn').addEventListener('click', closeEverything);
  document.getElementById('cancelObjectBtn').addEventListener('click', closeEverything);
  document.getElementById('cancelCircleBtn').addEventListener('click', closeEverything);
  document.getElementById('cancelOutletBtn').addEventListener('click', closeEverything);

  document.querySelectorAll('.dirButtons button').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('dirInput').value = btn.dataset.dir;
    });
  });

  document.getElementById('addWallBtn').addEventListener('click', () => {
    const x1 = parseFloat(document.getElementById('wallX').value);
    const y1 = parseFloat(document.getElementById('wallY').value);
    let angleDeg = parseFloat(document.getElementById('dirInput').value) || 0;
    const length = parseFloat(document.getElementById('lenInput').value);
    if (Number.isNaN(x1) || Number.isNaN(y1) || !length || length <= 0) return;

    const closest = nearestCardinalAngleDeg(angleDeg);
    if (closest.distance <= CARDINAL_SNAP_DEG) {
      angleDeg = closest.angle;
      document.getElementById('dirInput').value = closest.angle;
    }

    recordHistorySnapshot();
    const angleRad = (angleDeg * Math.PI) / 180;
    const x2 = x1 + length * Math.cos(angleRad);
    const y2 = y1 + length * Math.sin(angleRad);
    if (editingItemId) {
      const item = items.find((it) => it.id === editingItemId);
      if (item) Object.assign(item, { x1, y1, x2, y2 });
    } else {
      items.push({ id: nextId++, type: currentLinearType, x1, y1, x2, y2 });
    }
    renderLists();
    closeEverything();
  });

  document.getElementById('addObjectBtn').addEventListener('click', () => {
    const x = parseFloat(document.getElementById('objX').value);
    const y = parseFloat(document.getElementById('objY').value);
    const width = parseFloat(document.getElementById('objWidth').value);
    const height = parseFloat(document.getElementById('objHeight').value);
    const name = document.getElementById('objName').value.trim();
    const color = getPaletteValue(objColorSelect);
    if (Number.isNaN(x) || Number.isNaN(y) || !width || width <= 0 || !height || height <= 0) return;
    recordHistorySnapshot();
    if (editingItemId) {
      const item = items.find((it) => it.id === editingItemId);
      if (item) Object.assign(item, { x, y, width, height, name, color });
    } else {
      items.push({ id: nextId++, type: pendingObjectType, x, y, width, height, name, color });
    }
    renderLists();
    closeEverything();
  });

  document.getElementById('addCircleBtn').addEventListener('click', () => {
    const x = parseFloat(document.getElementById('circleX').value);
    const y = parseFloat(document.getElementById('circleY').value);
    const diameter = parseFloat(document.getElementById('circleDiameter').value);
    const name = document.getElementById('circleName').value.trim();
    const color = getPaletteValue(circleColorSelect);
    if (Number.isNaN(x) || Number.isNaN(y) || !diameter || diameter <= 0) return;
    recordHistorySnapshot();
    if (editingItemId) {
      const item = items.find((it) => it.id === editingItemId);
      if (item) Object.assign(item, { x, y, diameter, name, color });
    } else {
      items.push({ id: nextId++, type: 'circle', x, y, diameter, name, color });
    }
    renderLists();
    closeEverything();
  });

  document.getElementById('addOutletBtn').addEventListener('click', () => {
    const x = parseFloat(document.getElementById('outletX').value);
    const y = parseFloat(document.getElementById('outletY').value);
    if (Number.isNaN(x) || Number.isNaN(y)) return;
    recordHistorySnapshot();
    if (editingItemId) {
      const item = items.find((it) => it.id === editingItemId);
      if (item) Object.assign(item, { x, y });
    } else {
      items.push({ id: nextId++, type: 'outlet', x, y });
    }
    renderLists();
    closeEverything();
  });

  document.getElementById('deleteWallBtn').addEventListener('click', () => {
    if (editingItemId) removeItem(editingItemId);
    closeEverything();
  });

  document.getElementById('deleteObjectBtn').addEventListener('click', () => {
    if (editingItemId) removeItem(editingItemId);
    closeEverything();
  });

  document.getElementById('deleteCircleBtn').addEventListener('click', () => {
    if (editingItemId) removeItem(editingItemId);
    closeEverything();
  });

  document.getElementById('deleteOutletBtn').addEventListener('click', () => {
    if (editingItemId) removeItem(editingItemId);
    closeEverything();
  });

  document.getElementById('moveWallBtn').addEventListener('click', () => {
    if (!editingItemId) return;
    const item = items.find((it) => it.id === editingItemId);
    if (item) startMoveMode(item);
  });

  document.getElementById('moveObjectBtn').addEventListener('click', () => {
    if (!editingItemId) return;
    const item = items.find((it) => it.id === editingItemId);
    if (item) startMoveMode(item);
  });

  document.getElementById('moveCircleBtn').addEventListener('click', () => {
    if (!editingItemId) return;
    const item = items.find((it) => it.id === editingItemId);
    if (item) startMoveMode(item);
  });

  document.getElementById('moveOutletBtn').addEventListener('click', () => {
    if (!editingItemId) return;
    const item = items.find((it) => it.id === editingItemId);
    if (item) startMoveMode(item);
  });

  // submit on Enter / close on Escape inside any popup
  allPopups.forEach((popup) => {
    popup.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (popup === wallForm) document.getElementById('addWallBtn').click();
        else if (popup === objectForm) document.getElementById('addObjectBtn').click();
        else if (popup === circleForm) document.getElementById('addCircleBtn').click();
        else if (popup === outletForm) document.getElementById('addOutletBtn').click();
        else if (popup === importCodeForm) document.getElementById('generateImportBtn').click();
      } else if (e.key === 'Escape') {
        closeEverything();
      }
    });
  });

  window.addEventListener('keydown', (e) => {
    if ((movingItemState || wallDraftState) && e.key === 'Escape') {
      closeEverything();
      draw();
    }
  });

  // ---- Undo / clear ----
  document.getElementById('undoBtn').addEventListener('click', undoHistory);
  document.getElementById('redoBtn').addEventListener('click', redoHistory);
  document.getElementById('clearBtn').addEventListener('click', () => {
    if (items.length && !confirm(t('clearAllConfirm'))) return;
    recordHistorySnapshot();
    items = [];
    renderLists();
  });

  // ---- Collapsible panels ----
  function setupCollapse(panelId, btnId) {
    const panel = document.getElementById(panelId);
    const btn = document.getElementById(btnId);
    btn.addEventListener('click', () => {
      panel.classList.toggle('collapsed');
      btn.textContent = panel.classList.contains('collapsed') ? '+' : '–';
    });
  }
  setupCollapse('hud', 'hudCollapseBtn');
  setupCollapse('itemList', 'itemListCollapseBtn');

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      applyTheme(themeMode === 'light' ? 'dark' : 'light');
    });
  }

  function openFileMenu() {
    hideAllPopups();
    refreshSaveList();
    const rect = fileBtn.getBoundingClientRect();
    positionPopup(fileMenu, rect.left, rect.bottom + 8);
  }

  function openSettingsMenu() {
    hideAllPopups();
    languageSelect.value = currentLanguage;
    const rect = settingsBtn.getBoundingClientRect();
    positionPopup(settingsMenu, rect.left, rect.top - 8);
  }

  fileBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (fileMenu.classList.contains('hidden')) openFileMenu();
    else hideAllPopups();
  });

  settingsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (settingsMenu.classList.contains('hidden')) openSettingsMenu();
    else hideAllPopups();
  });

  closeSettingsBtn.addEventListener('click', hideAllPopups);
  languageSelect.addEventListener('change', () => applyLanguage(languageSelect.value));

  document.getElementById('closeFileMenuBtn').addEventListener('click', hideAllPopups);
  document.getElementById('saveFileBtn').addEventListener('click', () => {
    if (!currentSaveName) {
      const name = promptForSaveName();
      if (!name) return;
      saveProject(name);
    } else {
      saveProject(currentSaveName);
    }
  });
  document.getElementById('saveAsBtn').addEventListener('click', () => {
    const name = promptForSaveName(currentSaveName || 'Ny fil');
    if (!name) return;
    saveProject(name);
  });
  document.getElementById('newFileBtn').addEventListener('click', () => {
    if (items.length && !confirm(t('newFileConfirm'))) return;
    newProject();
  });

  function openExportCodeForm() {
    hideAllPopups();
    const code = encodeDesignState(buildProjectState());
    exportCodeOutput.value = code;
    const rect = fileBtn.getBoundingClientRect();
    positionPopup(exportCodeForm, rect.left, rect.bottom + 8);
    exportCodeOutput.focus();
    exportCodeOutput.select();
  }

  function openImportCodeForm() {
    hideAllPopups();
    importCodeInput.value = '';
    importCodeError.textContent = '';
    const rect = fileBtn.getBoundingClientRect();
    positionPopup(importCodeForm, rect.left, rect.bottom + 8);
    importCodeInput.focus();
  }

  document.getElementById('exportCodeBtn').addEventListener('click', openExportCodeForm);
  document.getElementById('importCodeBtn').addEventListener('click', openImportCodeForm);
  document.getElementById('closeExportCodeBtn').addEventListener('click', closeEverything);
  document.getElementById('cancelImportCodeBtn').addEventListener('click', closeEverything);

  document.getElementById('copyExportCodeBtn').addEventListener('click', async () => {
    exportCodeOutput.focus();
    exportCodeOutput.select();
    let copied = false;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(exportCodeOutput.value);
        copied = true;
      } catch (error) {
        copied = false;
      }
    }
    if (!copied) {
      try {
        copied = document.execCommand('copy');
      } catch (error) {
        copied = false;
      }
    }
    showSaveStatus(copied ? t('codeCopied') : t('codeCopyManual'));
  });

  document.getElementById('generateImportBtn').addEventListener('click', () => {
    const code = importCodeInput.value.trim();
    if (!code) {
      importCodeError.textContent = t('importErrPasteFirst');
      return;
    }
    let state;
    try {
      state = decodeDesignState(code);
    } catch (error) {
      importCodeError.textContent = t('importErrInvalidCode');
      return;
    }
    if (!state || !Array.isArray(state.items)) {
      importCodeError.textContent = t('importErrInvalidDesign');
      return;
    }
    currentSaveName = '';
    localStorage.removeItem(LAST_PROJECT_KEY);
    closeEverything();
    applyProjectState(state);
    resetHistory();
    showSaveStatus(t('imported'));
  });

  window.setInterval(() => {
    if (currentSaveName) saveProject(currentSaveName);
  }, 180000);

  applyLanguage(currentLanguage);
  initializeProjectMenu();

  // ---- Start ----
  requestAnimationFrame(tick);
})();
