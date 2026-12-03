// Satu pintu untuk menggambar ulang layar.
// main.js mendaftarkan fungsi render-nya; fitur lain cukup memanggil render()
// tanpa perlu saling import (menghindari import melingkar).

let renderFn = () => {};

export function setRenderer(fn) {
  renderFn = fn;
}

export function render() {
  renderFn();
}
