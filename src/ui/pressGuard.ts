const HOLD_MS = 500;

/**
 * 進めるボタンの2度押しで、次の段や窓まで進まないようにする。
 * 進めた直後は同じ場所に次のボタンが出るので、少しのあいだ押しても受けない。
 */
export class PressGuard {
  #timer: number | undefined;

  hold(): void {
    window.clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => {
      this.#timer = undefined;
    }, HOLD_MS);
  }

  get isHeld(): boolean {
    return this.#timer !== undefined;
  }
}
