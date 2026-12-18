/**
 * Trilha de auditoria desativada por opção da gestão escolar (reduz latência e tráfego no MongoDB Atlas).
 * Mantém assinatura compatível como no-op seguro para chamadores legados.
 */
export async function registrarLogAuditoria() {
  return null;
}

if (typeof window !== 'undefined') {
  window.registrarLogAuditoria = registrarLogAuditoria;
}

export default registrarLogAuditoria;
