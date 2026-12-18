'use client';

import { DocumentCard } from '@/presentation/components/molecules/DocumentCard';
import { uploadAutoDocumentAction, deleteAutoDocumentAction } from '../documentActions';

interface DocField {
    id: string;
    label: string;
    description: string;
}

const VEHICLE_DOCS: DocField[] = [
    { id: 'url_factura', label: 'Factura / IVA', description: 'Documento de propiedad u origen' },
    { id: 'url_tarjeta_circulacion', label: 'Tarjeta de Circulación', description: 'Permiso de tránsito vigente' },
    { id: 'url_poliza_seguro', label: 'Póliza de Seguro', description: 'Seguro actual de la unidad' },
    { id: 'url_ine_propietario', label: 'INE Propietario', description: 'Identificación del dueño anterior' },
    { id: 'url_contrato_compraventa', label: 'Contrato Compra-Venta', description: 'Cierre de trato legal' },
    { id: 'url_doc_extra_1', label: 'Documento Extra 1', description: 'Documento adicional del vehículo' },
    { id: 'url_doc_extra_2', label: 'Documento Extra 2', description: 'Documento adicional del vehículo' },
    { id: 'url_doc_extra_3', label: 'Documento Extra 3', description: 'Documento adicional del vehículo' },
];

interface Props {
    autoId: number;
    initialData: Record<string, string | null>;
    role?: string;
}

export function AutoDocumentManager({ autoId, initialData }: Props) {
    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
            {VEHICLE_DOCS.map((doc) => (
                <DocumentCard 
                    key={doc.id} 
                    id={autoId}
                    field={doc.id} 
                    label={doc.label} 
                    description={doc.description}
                    url={initialData[doc.id] || undefined} 
                    onUpload={uploadAutoDocumentAction}
                    onDelete={deleteAutoDocumentAction}
                    readOnly={false}
                />
            ))}
        </div>
    );
}


