'use server';

import { MySQLClientRepository } from "@/infrastructure/repositories/MySQLClientRepository";
import { getSession } from "@/core/usecases/authService";
import { MySQLAutoRepository } from "@/infrastructure/repositories/MySQLAutoRepository";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import pool from "@/infrastructure/db/connection";
import { ResultSetHeader } from "mysql2";

export async function getAvailableAutosAction(query: string) {
  const repo = new MySQLAutoRepository();
// Filter by 'inventario' status as per user request
  return await repo.getAll({ search: query, estado_logico: 'inventario' });
}

export async function checkPhoneAction(phone: string) {
  const repo = new MySQLClientRepository();
  const existing = await repo.findByPhone(phone);
  if (existing) {
    return { 
      exists: true, 
      name: existing.nombre,
      vendor: existing.nombre_vendedor || 'Sistema'
    };
  }
  return { exists: false };
}

export async function createClientAction(formData: FormData) {
  const clientRepo = new MySQLClientRepository();
  const session = await getSession();

  if (!session) return { error: 'No tienes una sesión activa' };

  const nombre = formData.get('nombre') as string;
  const telefono = formData.get('telefono') as string;
  const origen = formData.get('origen') as any;
  const probabilidad = formData.get('probabilidad') as any;
  const comentarios = formData.get('comentarios') as string;
  const incluirAuto = formData.get('incluir_auto') === 'true';

  const autoMarca = (formData.get('auto_marca') as string) || '';
  const autoModelo = (formData.get('auto_modelo') as string) || '';
  const autoAnio = parseInt((formData.get('auto_anio') as string) || '0', 10);
  const autoTipo = (formData.get('auto_tipo') as string) || 'sedan';
  const autoPrecioVenta = parseFloat((formData.get('auto_precio_venta') as string) || '0');
  const autoFechaVenta = (formData.get('auto_fecha_venta') as string) || '';

  if (incluirAuto) {
    if (!autoMarca.trim() || !autoModelo.trim() || !autoAnio || !autoPrecioVenta || autoPrecioVenta <= 0 || !autoFechaVenta) {
      return { error: 'Si deseas agregar un auto vendido, completa marca, modelo, año, precio y fecha de venta.' };
    }
  }



  if (!nombre || !telefono) {
    return { error: 'Nombre y teléfono son obligatorios' };
  }

  try {
    // 1. Create or get Client
    let clientId: number;
    const existing = await clientRepo.findByPhone(telefono);
    
    if (existing) {
      clientId = existing.id;
      // Optionally update probability/comments if lead exists
      await clientRepo.update(clientId, { probabilidad, comentarios_vendedor: comentarios });
    } else {
      clientId = await clientRepo.create({
        nombre,
        telefono,
        id_vendedor: session.userId as number,
        origen: origen || 'piso',
        probabilidad: probabilidad || 'frio',
        comentarios_vendedor: comentarios || '',
      });
    }



    if (incluirAuto) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [autoResult] = await conn.query<ResultSetHeader>(
          `INSERT INTO autos (marca, modelo, anio, tipo, estado_logico, fecha_registro_inventario, fecha_creacion, precio_publicacion)
           VALUES (?, ?, ?, ?, 'venta', ?, NOW(), ?)`,
          [autoMarca.trim(), autoModelo.trim(), autoAnio, autoTipo, autoFechaVenta, autoPrecioVenta]
        );
        const idAuto = autoResult.insertId;

        await conn.query<ResultSetHeader>(
          `INSERT INTO ventas (id_auto, id_cliente, id_vendedor, fecha_venta, costo_acondicionamiento, precio_venta)
           VALUES (?, ?, ?, ?, 0.00, ?)`,
          [idAuto, clientId, session.userId as number, new Date(autoFechaVenta), autoPrecioVenta]
        );

        await conn.query(
          "UPDATE clientes SET probabilidad = 'venta' WHERE id = ?",
          [clientId]
        );
        await conn.commit();
      } catch (txErr) {
        await conn.rollback();
        throw txErr;
      } finally {
        conn.release();
      }
    }

  } catch (err) {
    console.error(err);
    return { error: 'Error al procesar el registro' };
  }

  revalidatePath('/clientes');
  revalidatePath('/apartados');
  revalidatePath('/ventas');
  revalidatePath('/');
  redirect('/clientes');
}
