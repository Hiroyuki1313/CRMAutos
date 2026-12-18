import { IAutoRepository, AutoFilterParams } from '../../core/domain/repositories/IAutoRepository';
import { Auto, EstadoLogicoAuto } from '../../core/domain/entities/Auto';
import pool from '../db/connection';
import { RowDataPacket, ResultSetHeader } from 'mysql2';

export class MySQLAutoRepository implements IAutoRepository {
  async findById(id: number): Promise<Auto | null> {
    const [rows] = await pool.query<RowDataPacket[]>(`
      SELECT *, 
      (SELECT COUNT(*) FROM apartados WHERE id_carro = autos.id AND probabilidad NOT IN ('Venta', 'Rechazo')) as apartados_count
      FROM autos 
      WHERE id = ?
    `, [id]);
    if (rows.length === 0) return null;
    return rows[0] as Auto;
  }

  async getAll(filter?: AutoFilterParams): Promise<Auto[]> {
    let query = `
      SELECT *, 
      (SELECT COUNT(*) FROM apartados WHERE id_carro = autos.id AND apartado_realizado = 1 AND probabilidad NOT IN ('Venta', 'Rechazo')) as apartados_count,
      (SELECT COUNT(*) FROM apartados WHERE id_carro = autos.id AND (apartado_realizado = 0 OR apartado_realizado IS NULL) AND probabilidad NOT IN ('Venta', 'Rechazo')) as interesados_count
      FROM autos 
      WHERE 1=1
    `;
    const params: any[] = [];
    
    if (filter?.estado_logico) {
      query += ' AND estado_logico = ?';
      params.push(filter.estado_logico);
    }

    if (filter?.tab === 'frio') {
      query += " AND estado_logico = 'frio'";
    } else if (filter?.tab === 'ventas') {
      query += " AND estado_logico = 'venta'";
    } else if (filter?.tab === 'apartado') {
      query += " AND estado_logico = 'inventario' AND id IN (SELECT id_carro FROM apartados WHERE apartado_realizado = 1 AND probabilidad NOT IN ('Venta', 'Rechazo'))"; 
    } else if (filter?.tab === 'interes') {
      query += " AND estado_logico = 'inventario' AND id IN (SELECT id_carro FROM apartados WHERE (apartado_realizado = 0 OR apartado_realizado IS NULL) AND probabilidad NOT IN ('Venta', 'Rechazo')) AND id NOT IN (SELECT id_carro FROM apartados WHERE apartado_realizado = 1 AND probabilidad NOT IN ('Venta', 'Rechazo'))";
    } else if (filter?.tab === 'disponibles') {
      query += " AND estado_logico = 'inventario' AND id NOT IN (SELECT id_carro FROM apartados WHERE apartado_realizado = 1 AND probabilidad NOT IN ('Venta', 'Rechazo'))";
    } else if (filter?.tab === 'todos') {
      query += " AND estado_logico = 'inventario'";
    }

    if (filter?.search) {
      query += ' AND (marca LIKE ? OR modelo LIKE ? OR anio LIKE ?)';
      const term = `%${filter.search}%`;
      params.push(term, term, term);
    }

    if (filter?.vin) {
      const cleanVin = filter.vin.trim();
      query += ' AND (RIGHT(vin, 4) = ? OR vin LIKE ?)';
      params.push(cleanVin, `%${cleanVin}%`);
    }
    
    query += ' ORDER BY id DESC';
    const [rows] = await pool.query<RowDataPacket[]>(query, params);
    return rows as Auto[];
  }

  async create(auto: Omit<Auto, 'id' | 'fecha_creacion'>): Promise<number> {
    const { 
      marca, modelo, anio, tipo, fotos_url, estado_logico, fecha_registro_inventario,
      version, kilometraje, numero_duenos, es_toma_avaluo,
      url_factura, url_tarjeta_circulacion, url_poliza_seguro, url_ine_propietario, url_contrato_compraventa,
      url_doc_extra_1, url_doc_extra_2, url_doc_extra_3,
      folio_interno, vin, color, placas, precio_publicacion, precio_min_autorizado, precio_objetivo
    } = auto;

    const [result] = await pool.query<ResultSetHeader>(
      `INSERT INTO autos (
        marca, modelo, anio, tipo, fotos_url, estado_logico, fecha_registro_inventario, fecha_creacion,
        version, kilometraje, numero_duenos, es_toma_avaluo,
        url_factura, url_tarjeta_circulacion, url_poliza_seguro, url_ine_propietario, url_contrato_compraventa,
        url_doc_extra_1, url_doc_extra_2, url_doc_extra_3,
        folio_interno, vin, color, placas, precio_publicacion, precio_min_autorizado, precio_objetivo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        marca, modelo, anio, tipo, 
        (!fotos_url || (Array.isArray(fotos_url) && fotos_url.length === 0)) ? null : (typeof fotos_url === 'string' ? fotos_url : JSON.stringify(fotos_url)), 
        estado_logico, fecha_registro_inventario,
        version || null, kilometraje || 0, numero_duenos || 1, es_toma_avaluo ? 1 : 0,
        url_factura || null, url_tarjeta_circulacion || null, url_poliza_seguro || null, url_ine_propietario || null, url_contrato_compraventa || null,
        url_doc_extra_1 || null, url_doc_extra_2 || null, url_doc_extra_3 || null,
        folio_interno || null, vin || null, color || null, placas || null,
        precio_publicacion || 0, precio_min_autorizado || 0, precio_objetivo || 0
      ]
    );
    return result.insertId;
  }


  async updateStatus(id: number, nuevoEstado: EstadoLogicoAuto): Promise<boolean> {
    const [result] = await pool.query<ResultSetHeader>(
      'UPDATE autos SET estado_logico = ? WHERE id = ?',
      [nuevoEstado, id]
    );
    return result.affectedRows > 0;
  }

  async update(id: number, auto: Partial<Auto>): Promise<boolean> {
    // Basic implementation for dynamic updates
    const updates: string[] = [];
    const params: any[] = [];
    
    for (const [key, value] of Object.entries(auto)) {
      if (key !== 'id') {
        updates.push(`${key} = ?`);
        if (key === 'fotos_url') {
          if (!value || (Array.isArray(value) && value.length === 0)) {
            params.push(null); // Guardar null para indicar ausencia real de fotos
          } else {
            params.push(typeof value === 'string' ? value : JSON.stringify(value));
          }
        } else {
          params.push(value);
        }
      }
    }
    
    if (updates.length === 0) return true;
    params.push(id);
    
    const [result] = await pool.query<ResultSetHeader>(
      `UPDATE autos SET ${updates.join(', ')} WHERE id = ?`,
      params
    );
    return result.affectedRows > 0;
  }

  async delete(id: number): Promise<boolean> {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      // Desvincular de apartados/seguimientos para evitar datos huérfanos
      await connection.query('UPDATE apartados SET id_carro = NULL WHERE id_carro = ?', [id]);
      // Borrar de autos
      const [result] = await connection.query<ResultSetHeader>('DELETE FROM autos WHERE id = ?', [id]);
      await connection.commit();
      return result.affectedRows > 0;
    } catch (e) {
      await connection.rollback();
      throw e;
    } finally {
      connection.release();
    }
  }
}
