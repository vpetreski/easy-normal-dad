// The UI module: text, widgets, HUD, overlays, i18n strings and touch controls (see src/contracts.ts).
// The game scene and the app use: drawText/TextOpts, drawHud, drawTouchControls, drawLevelIntro,
// PermissionPrompt/PromptResult, PauseMenu/PauseResult, Toasts.
export { drawText, drawParagraph, paragraphHeight, wrapText, measureText, formatTime, formatScore, fontString } from './text';
export type { TextOpts, ParagraphOpts } from './text';
export { drawHud, drawLevelIntro, drawTouchControls, rollScore } from './hud';
export { PermissionPrompt, promptHeader } from './prompt';
export type { PromptResult } from './prompt';
export { PauseMenu } from './pause';
export type { PauseResult } from './pause';
export { Toasts } from './toasts';
export { Terminal } from './terminal';
export {
  FocusNav, drawButton, drawPanel, drawToggle, drawSlider, drawChoice, drawFocusRing, roundRect, layoutRow, layoutGrid,
  nextInDirection, inRect, drawLangPill, hitRect, hitTest, MIN_TAP, sliderValueAt,
} from './widgets';
export { toggleLang, langShortcut } from './uiinput';
export type { Focusable, NavEvent } from './widgets';
export {
  drawSockIcon, drawMachineIcon, drawNose, drawHands, drawPizzaSlice, drawClapIcon, drawHeart, drawAchievementIcon,
  drawGlyph,
} from './icons';
export { drawIris, drawFade, Outro } from './transition';
export { drawBackdrop, drawVignette } from './backdrop';
export { C as UI_COLORS, syncTheme } from './theme';
export { ACHIEVEMENTS, TIP_COUNT } from './strings';
