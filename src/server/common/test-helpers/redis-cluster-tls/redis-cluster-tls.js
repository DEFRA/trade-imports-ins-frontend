import { fileURLToPath } from 'node:url'
import { GenericContainer, Wait } from 'testcontainers'

import { containerImage } from '../containers/container-image.js'
import { makeSelfSignedCertificate } from '../self-signed-certificate.js'

const firstNodePort = 6379
const nodeCount = 3
const clusterPorts = Array.from(
  { length: nodeCount },
  (_, index) => firstNodePort + index
)

/**
 * Starts a three-node Redis cluster that accepts only TLS, on host ports
 * 6379, 6380 and 6381 of 127.0.0.1, with a self-signed certificate for
 * 127.0.0.1 that no default trust store holds.
 *
 * @returns {Promise<{ certificateBase64: string, stop: () => Promise<void> }>}
 *   the certificate, base64-encoded PEM as a TRUSTSTORE_ variable holds it,
 *   and a function that stops the cluster
 */
export const startTlsRedisCluster = async () => {
  const { cert, key, certificateBase64 } = makeSelfSignedCertificate()
  const startScript = fileURLToPath(
    new URL('./start-cluster.sh', import.meta.url)
  )

  const container = await new GenericContainer(containerImage('redis'))
    .withExposedPorts(
      ...clusterPorts.map((port) => ({ container: port, host: port }))
    )
    .withCopyContentToContainer([
      { content: cert, target: '/tls/cert.pem' },
      { content: key, target: '/tls/key.pem' }
    ])
    .withCopyFilesToContainer([
      { source: startScript, target: '/start-cluster.sh', mode: 0o755 }
    ])
    .withEntrypoint(['/bin/sh'])
    .withCommand(['/start-cluster.sh'])
    .withWaitStrategy(Wait.forLogMessage('Redis cluster ready'))
    .start()

  return {
    certificateBase64,
    stop: async () => {
      await container.stop()
    }
  }
}
