type Go = (path: string) => void;

let go: Go | null = null;

/** 由根布局里的客户端组件注册。接口层不直接改 window.location。 */
export function registerAppNavigator(next: Go | null) {
  go = next;
}

export function navigateApp(path: string) {
  if (go) go(path);
}
