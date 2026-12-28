/** Something the person can put right, said in words they can act on. */
export class WatchProblem extends Error { constructor(message: string, public status = 400) { super(message); } }
