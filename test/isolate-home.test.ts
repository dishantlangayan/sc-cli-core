import {describe, it} from 'mocha'
import {homedir, userInfo} from 'node:os'

import {expect} from './setup.js'

describe('test home directory', () => {
  it('is not the real home directory', () => {
    // userInfo() reads the OS user database, so it ignores the HOME override
    expect(homedir()).to.not.equal(userInfo().homedir)
  })
})
