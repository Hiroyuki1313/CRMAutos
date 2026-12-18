'use server';

import { getSession } from "@/core/usecases/authService";
import pool from "@/infrastructure/db/connection";
import { ResultSetHeader } from "mysql2";
import { revalidatePath } from "next/cache";

export interface AddSaleFromDirectorioInput {
  id_cliente: number;
  id_vendedor: number;
  marca: string;
  modelo: string;
  anio: number;
  tipo: string;
  precio_venta: number;
  fecha_venta: string;
}

export async function addSaleFromDirectorioAction(input: AddSaleFromDirectorioInput) {
  const session = await getSession();
  if (!session) return { error: "No autorizado" };

  const { id_cliente, id_vendedor, marca, modelo, anio, tipo, precio_venta, fecha_venta } = input;

  if (!id_cliente || !marca?.trim() || !modelo?.trim() || !anio || !precio_venta || precio_venta <= 0 || !fecha_venta) {
    return { error: "Todos los campos son obligatorios y el precio debe ser mayor a cero." };
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Insertar vehículo en autos con estado_logico = 'venta'
    const [autoResult] = await conn.query<ResultSetHeader>(
      `INSERT INTO autos (marca, modelo, anio, tipo, estado_logico, fecha_registro_inventario, fecha_creacion, precio_publicacion)
       VALUES (?, ?, ?, ?, 'venta', ?, NOW(), ?)`,
      [marca.trim(), modelo.trim(), anio, tipo || 'sedan', fecha_venta, precio_venta]
    );
    const id_auto = autoResult.insertId;

    // 2. Insertar registro en ventas
    await conn.query<ResultSetHeader>(
      `INSERT INTO ventas (id_auto, id_cliente, id_vendedor, fecha_venta, costo_acondicionamiento, precio_venta)
       VALUES (?, ?, ?, ?, 0.00, ?)`,
      [id_auto, id_cliente, id_vendedor || (session.userId as number), new Date(fecha_venta), precio_venta]
    );

    // 3. Asegurar que el cliente tenga probabilidad = 'venta'
    await conn.query(
      "UPDATE clientes SET probabilidad = 'venta' WHERE id = ?",
      [id_cliente]
    );

    await conn.commit();
    revalidatePath('/clientes');
    revalidatePath('/ventas');
    revalidatePath('/');
    return { success: true };
  } catch (error: any) {
    await conn.rollback();
    console.error("addSaleFromDirectorioAction Error:", error);
    return { error: "Error interno al registrar la venta." };
  } finally {
    conn.release();
  }
}
