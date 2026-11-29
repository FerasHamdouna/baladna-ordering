/**
 * Launch step: the owner's admin account with a private PIN.
 *
 *   npm run staff:create-admin -w @baladna/api
 *
 * Asks for a name and a 4–6 digit PIN (typed twice, hidden). Then every account still on a public
 * dev PIN (1111 / 2222 / 9999) is turned off. Run it again with the same name to reset a forgotten
 * owner PIN. Without a terminal (e.g. a server shell that cannot hide input), set ADMIN_NAME and
 * ADMIN_PIN in the environment for one run instead.
 */
import { stdin, stdout } from 'node:process'
import { createInterface } from 'node:readline/promises'
import { OwnerSetupError, setUpOwner } from '../modules/staff/owner'
import { db, sql } from './client'

/** Reads one line without echoing it (the PIN never shows on screen or in shell history). */
function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    stdout.write(question)
    stdin.setRawMode?.(true)
    stdin.resume()
    stdin.setEncoding('utf8')
    let value = ''
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode?.(false)
          stdin.pause()
          stdin.off('data', onData)
          stdout.write('\n')
          return resolve(value)
        }
        if (ch === '\u0003') {
          stdout.write('\n')
          process.exit(130) // Ctrl-C
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value) {
            value = value.slice(0, -1)
            stdout.write('\b \b')
          }
        } else if (/\d/.test(ch)) {
          value += ch
          stdout.write('•')
        }
      }
    }
    stdin.on('data', onData)
  })
}

async function main() {
  let name = process.env.ADMIN_NAME
  let pin = process.env.ADMIN_PIN
  if (!name || !pin) {
    if (!stdin.isTTY) throw new OwnerSetupError('شغّل الأمر بتيرمنال، أو حط ADMIN_NAME و ADMIN_PIN')
    console.log('\nحساب صاحب المطعم (مدير). الرمز من 4 لـ 6 أرقام، وما بيبيّن وانت بتكتبه.\n')
    const rl = createInterface({ input: stdin, output: stdout })
    name = (await rl.question('الاسم: ')).trim()
    rl.close()
    pin = await askHidden('الرمز: ')
    const again = await askHidden('الرمز مرة ثانية: ')
    if (pin !== again) throw new OwnerSetupError('الرمزين مش زي بعض، جرّب مرة ثانية')
  }

  const { owner, created, deactivated } = await setUpOwner(db, { name, pin })
  console.log(`\n✓ ${created ? 'انعمل' : 'تحدّث'} حساب المدير «${owner.name}». ادخل برمزك من 5 كبسات على «بلدنا».`)
  if (deactivated.length) console.log(`✓ انوقفت الحسابات اللي برموز معروفة: ${deactivated.join('، ')}`)
  console.log('  حسابات الكاشير والمطبخ اعملها من الإعدادات ← الموظفين.\n')
}

try {
  await main()
} catch (e) {
  if (e instanceof OwnerSetupError) {
    console.error(`\n✗ ${e.message}\n`)
    process.exitCode = 1
  } else throw e
} finally {
  await sql.end()
}
