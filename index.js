const express = require('express');
const oracledb = require('oracledb');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 8080;

app.use(cors());
app.use(express.json());

oracledb.initOracleClient();

const dbConfig = {
  user: process.env.ORACLE_USER,
  password: process.env.ORACLE_PASSWORD,
  connectString: `${process.env.ORACLE_HOST}:${process.env.ORACLE_PORT}/${process.env.ORACLE_SERVICE_NAME}`
};

// Helper function to format dates for Oracle
function formatDateForOracle(dateStr) {
  if (!dateStr) return null;
  
  // If it's already in YYYY-MM-DD format, return as is
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return dateStr;
  }
  
  // If it's ISO format (YYYY-MM-DDTHH:mm:ss), extract just the date part
  if (dateStr.includes('T')) {
    return dateStr.split('T')[0];
  }
  
  // Try to parse and format
  const date = new Date(dateStr);
  if (!isNaN(date.getTime())) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  
  return dateStr;
}

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.post('/api/validate-material', async (req, res) => {
  let connection;
  try {
    connection = await oracledb.getConnection(dbConfig);
    const result = await connection.execute(
      `SELECT WLXX_WLID FROM WLXX WHERE WLXX_WLID = :wlid`,
      { wlid: req.body.wlid }
    );
    res.json({ exists: result.rows.length > 0 });
  } catch (error) {
    console.error('Database error:', error);
    res.status(500).json({ success: false, error: error.message });
  } finally {
    if (connection) await connection.close();
  }
});

app.post('/api/submit-tasks', async (req, res) => {
  let connection;
  try {
    connection = await oracledb.getConnection(dbConfig);
    
    for (const task of req.body.tasks) {
      // Format dates before insertion
      const jhkgrq = formatDateForOracle(task.WO_JHKGRQ);
      const jhwgrq = formatDateForOracle(task.WO_JHWGRQ);
      
      console.log('Inserting task:', {
        woid: task.WO_WOID,
        jhkgrq,
        jhwgrq,
        original_jhkgrq: task.WO_JHKGRQ,
        original_jhwgrq: task.WO_JHWGRQ
      });
      
      await connection.execute(
        `INSERT INTO WO (
          WO_WOID, WO_GCID, WO_WLID, WO_XQSL,
          WO_JHKGRQ, WO_JHWGRQ, WO_BMID, WO_ZLH,
          WO_LX, WO_ZT, WO_DZSC, WO_BZ,
          WO_WHRID, WO_WHR, WO_WHSJ
        ) VALUES (
          :woid, :gcid, :wlid, :xqsl,
          TO_DATE(:jhkgrq, 'YYYY-MM-DD'), 
          TO_DATE(:jhwgrq, 'YYYY-MM-DD'),
          :bmid, :zlh, :lx, :zt, :dzsc, :bz,
          :whrid, :whr, SYSDATE
        )`,
        {
          woid: task.WO_WOID,
          gcid: task.WO_GCID,
          wlid: task.WO_WLID,
          xqsl: parseFloat(task.WO_XQSL),
          jhkgrq: jhkgrq,
          jhwgrq: jhwgrq,
          bmid: task.WO_BMID,
          zlh: task.WO_ZLH,
          lx: task.WO_LX,
          zt: task.WO_ZT,
          dzsc: task.WO_DZSC,
          bz: task.WO_BZ || '',
          whrid: task.WO_WHRID,
          whr: task.WO_WHR
        },
        { autoCommit: false }
      );
    }
    
    await connection.commit();
    res.json({ success: true });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Database error:', error);
    res.status(500).json({ success: false, error: error.message });
  } finally {
    if (connection) await connection.close();
  }
});

app.listen(PORT, () => {
  console.log(`Oracle proxy server listening on port ${PORT}`);
});
