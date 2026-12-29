import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

/**
 * Makes a self-signed CA certificate for `localhost` and `127.0.0.1` that no
 * default trust store holds, with the host's `openssl`.
 *
 * @returns {{ cert: string, key: string, certificateBase64: string }} the
 *   certificate and its private key as PEM, and the certificate as
 *   base64-encoded PEM, the form a TRUSTSTORE_ variable holds
 */
export const makeSelfSignedCertificate = () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'self-signed-'))
  try {
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=localhost',
        '-addext',
        'subjectAltName=IP:127.0.0.1,DNS:localhost',
        '-addext',
        'basicConstraints=critical,CA:TRUE',
        '-keyout',
        path.join(directory, 'key.pem'),
        '-out',
        path.join(directory, 'cert.pem')
      ],
      { stdio: 'pipe' }
    )
    const cert = readFileSync(path.join(directory, 'cert.pem'), 'utf8')
    return {
      cert,
      key: readFileSync(path.join(directory, 'key.pem'), 'utf8'),
      certificateBase64: Buffer.from(cert).toString('base64')
    }
  } finally {
    rmSync(directory, { recursive: true })
  }
}
