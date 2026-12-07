import ListaClientes from '@/components/ListaClientes'
import { listarClientes } from '@/lib/datos/clientes'

export const dynamic = 'force-dynamic'

export default async function ClientesPage() {
  const { clientes, programaActivo } = await listarClientes()
  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Clientes</h1>
        <p className="sub mt-1">{clientes.length} clientes registrados. Se cargan solos al registrar una venta con su WhatsApp.</p>
      </div>
      <ListaClientes clientes={clientes} programaActivo={programaActivo} />
    </div>
  )
}
