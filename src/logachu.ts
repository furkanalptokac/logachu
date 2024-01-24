import { version } from '../package.json';

export default class Logachu {
  constructor() {
    //
  }
  public static greet(): string {
    const msg = `Greetings, from Logachu v${version.trim()}`;
    console.log(msg);
    return msg;
  }
}
