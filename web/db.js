// Small helper around the mssql package (ODBC driver).
// The app only SELECTs from views and EXECutes stored procedures:
// the SQL login it uses has no direct access to tables.
const sql = require('mssql/msnodesqlv8');

let poolPromise;
function getPool() {
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool({ connectionString: process.env.DB_CONNECTION })
      .connect()
      .catch((err) => {
        poolPromise = null;
        throw err;
      });
  }
  return poolPromise;
}

// Run a SELECT against a view. params: { name: value }
async function query(text, params = {}) {
  const pool = await getPool();
  const req = pool.request();
  for (const [name, value] of Object.entries(params)) req.input(name, value);
  const result = await req.query(text);
  return result.recordset || [];
}

// Execute a stored procedure.
// inputs: { name: value }, outputs: { name: sql.Int }
async function exec(proc, inputs = {}, outputs = {}) {
  const pool = await getPool();
  const req = pool.request();
  for (const [name, value] of Object.entries(inputs)) req.input(name, value);
  for (const [name, type] of Object.entries(outputs)) req.output(name, type);
  const result = await req.execute(proc);
  return { rows: result.recordset || [], output: result.output || {} };
}

// Errors raised by THROW 50000+ in our procedures are meant for the user.
function userMessage(err) {
  const num = err && (err.number || (err.originalError && err.originalError.info && err.originalError.info.number));
  if (num >= 50000) return err.message.replace(/^.*\]\s*/, '');
  if (num === 2601 || num === 2627) return 'That record already exists (duplicate).';
  if (num === 229 || num === 230) return 'The database refused this action (permission denied).';
  console.error(err);
  return 'Something went wrong while talking to the database.';
}

module.exports = { sql, query, exec, userMessage };
