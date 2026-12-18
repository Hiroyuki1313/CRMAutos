import { IClientRepository, ClientFilterParams } from '../../core/domain/repositories/IClientRepository';
import { Cliente } from '../../core/domain/entities/Cliente';
import pool from '../db/connection';
import { RowDataPacket, ResultSetHeader } from 'mysql2';

export class MySQLClientRepository implements IClientRepository {
  async findById(id: number): Promise<Cliente | null> {
    const [rows] = await pool.query<RowDataPacket[]>('SELECT * FROM clientes WHERE id = ?', [id]);
    return rows.length ? (rows[0] as Cliente) : null;
  }

  async findByPhone(telefono: string): Promise<Cliente | null> {
    const query = `
      SELECT c.*, u.nombre as nombre_vendedor 
      FROM clientes c 
      LEFT JOIN usuarios u ON c.id_vendedor = u.id 
      WHERE c.telefono = ?
    `;
    const [rows] = await pool.query<RowDataPacket[]>(query, [telefono]);
    return rows.length ? (rows[0] as Cliente) : null;
  }

  async getAll(filter?: ClientFilterParams): Promise<Cliente[]> {
    let query = `
      SELECT c.*, 
      u.nombre as nombre_vendedor,
      (EXISTS (SELECT 1 FROM apartados a WHERE a.telefono_prospecto = c.telefono AND a.probabilidad NOT IN ('Venta', 'Rechazo'))) as tiene_apartado
      FROM clientes c 
      LEFT JOIN usuarios u ON c.id_vendedor = u.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (filter?.vendedorId) {
      query += ` AND (c.id_vendedor = ? OR EXISTS (SELECT 1 FROM apartados a_v WHERE a_v.telefono_prospecto = c.telefono AND a_v.id_vendedor = ?))`;
      params.push(filter.vendedorId, filter.vendedorId);
    } else if (filter?.vendedorIds && filter.vendedorIds.length > 0) {
      const placeholders = filter.vendedorIds.map(() => '?').join(',');
      query += ` AND (c.id_vendedor IN (${placeholders}) OR EXISTS (SELECT 1 FROM apartados a_v WHERE a_v.telefono_prospecto = c.telefono AND a_v.id_vendedor IN (${placeholders})))`;
      params.push(...filter.vendedorIds, ...filter.vendedorIds);
    }

    if (filter?.search) {
      query += ' AND (c.nombre LIKE ? OR c.telefono LIKE ?)';
      params.push(`%${filter.search}%`, `%${filter.search}%`);
    }

    if (filter?.origen && filter.origen !== 'todos') {
      query += ' AND c.origen = ?';
      params.push(filter.origen);
    }

    if (filter?.tiene_apartado === 'con') {
      query += " AND EXISTS (SELECT 1 FROM apartados a WHERE a.telefono_prospecto = c.telefono AND a.probabilidad NOT IN ('Venta', 'Rechazo'))";
    } else if (filter?.tiene_apartado === 'sin') {
      query += " AND NOT EXISTS (SELECT 1 FROM apartados a WHERE a.telefono_prospecto = c.telefono AND a.probabilidad NOT IN ('Venta', 'Rechazo'))";
    }

    if (filter?.probabilidad && filter.probabilidad !== 'todos') {
      query += ' AND c.probabilidad = ?';
      params.push(filter.probabilidad);
    }

    query += ' ORDER BY c.id DESC';
    const [rows] = await pool.query<RowDataPacket[]>(query, params);
    const clients = rows as any[];

    if (clients.length > 0) {
      const clientIds = clients.map((c) => c.id);
      const placeholders = clientIds.map(() => '?').join(',');
      const [salesRows] = await pool.query<RowDataPacket[]>(
        `SELECT v.id AS id_venta, v.id_cliente, v.id_auto, v.precio_venta, v.fecha_venta,
                a.marca, a.modelo, a.anio
         FROM ventas v
         INNER JOIN autos a ON v.id_auto = a.id
         WHERE v.id_cliente IN (${placeholders})
         ORDER BY v.fecha_venta DESC, v.id DESC`,
        clientIds
      );

      const salesByClient = new Map<number, any[]>();
      for (const s of salesRows) {
        const list = salesByClient.get(s.id_cliente) || [];
        list.push({
          id_venta: s.id_venta,
          id_auto: s.id_auto,
          marca: s.marca,
          modelo: s.modelo,
          anio: s.anio,
          precio_venta: s.precio_venta,
          fecha_venta: s.fecha_venta,
        });
        salesByClient.set(s.id_cliente, list);
      }

      for (const c of clients) {
        c.autos_comprados = salesByClient.get(c.id) || [];
      }
    }

    return clients as Cliente[];
  }

  async create(client: Omit<Cliente, 'id' | 'fecha_registro'>): Promise<number> {
    const [result] = await pool.query<ResultSetHeader>(
      'INSERT INTO clientes SET ?',
      client
    );
    return result.insertId;
  }

  async update(id: number, client: Partial<Cliente>): Promise<boolean> {
    const updates: string[] = [];
    const params: any[] = [];
    
    for (const [key, value] of Object.entries(client)) {
      if (key !== 'id') {
        updates.push(`${key} = ?`);
        params.push(value);
      }
    }
    
    if (updates.length === 0) return true;
    params.push(id);
    
    const [result] = await pool.query<ResultSetHeader>(
      `UPDATE clientes SET ${updates.join(', ')} WHERE id = ?`,
      params
    );
    return result.affectedRows > 0;
  }

  async getProbabilityStats(vendedorId?: number): Promise<{ rechazo: number, frio: number, medio: number, alto: number, venta: number }> {
    let query = "";
    const params: any[] = [];

    if (vendedorId) {
      query = `
        SELECT c.probabilidad, COUNT(DISTINCT c.id) as count 
        FROM clientes c 
        LEFT JOIN apartados a ON c.telefono = a.telefono_prospecto 
        WHERE c.id_vendedor = ? OR a.id_vendedor = ?
        GROUP BY c.probabilidad
      `;
      params.push(vendedorId, vendedorId);
    } else {
      query = `
        SELECT probabilidad, COUNT(*) as count 
        FROM clientes 
        GROUP BY probabilidad
      `;
    }
    
    const [rows] = await pool.query<RowDataPacket[]>(query, params);
    
    const stats = { rechazo: 0, frio: 0, medio: 0, alto: 0, venta: 0 };
    rows.forEach(row => {
      const p = row.probabilidad as string;
      if (p in stats) {
        (stats as any)[p] = row.count;
      }
    });
    
    return stats;
  }
}
