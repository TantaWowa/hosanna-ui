export class NumberGame {
  guess = 5;
  score = 0;
  message = 'Find the hidden number from 1 to 9.';
  private target = 7;

  move(direction: number): void {
    this.guess = Math.max(1, Math.min(9, this.guess + direction));
  }

  submit(): void {
    if (this.guess < this.target) {
      this.message = 'Try a higher number.';
    } else if (this.guess > this.target) {
      this.message = 'Try a lower number.';
    } else {
      this.score++;
      this.target = this.target % 9 + 1;
      this.message = 'Correct! Find the next hidden number.';
    }
  }
}
