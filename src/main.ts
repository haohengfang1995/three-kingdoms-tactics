import './style.css';
import { nav, onAction } from './ui/app';
import { openHelp } from './ui/help';
// 各畫面模組在載入時登記自己的操作與畫面（見 ui/app.ts）
import './ui/menu';
import './ui/detail';
import './ui/battle';
import './ui/duel-session';

/**
 * 進入點。畫面分在 src/ui/：
 *   app.ts           根節點、視角、畫面切換與事件委派
 *   modes.ts         模式規則與牌組狀態
 *   menu.ts          選將畫面　detail.ts 武將詳情
 *   battle.ts        對戰畫面　battle-log.ts 戰報文字
 *   duel-session.ts  好友對戰的房間與連線
 *   card-view.ts     卡片、技能、狀態的共用 HTML　help.ts 遊戲說明
 */
onAction('help', () => openHelp());
nav.menu();
