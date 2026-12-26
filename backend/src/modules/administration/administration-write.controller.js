const { createAdministrationWriteService } = require('./administration-write.service');
function createAdministrationWriteController(pool, options) {
  const service = createAdministrationWriteService(pool, options);
  const handler = (method, status, hasId = false) => async (req, res) => {
    const data = await service[method](req.auth, ...(hasId ? [req.params.id, req.body] : [req.body]));
    res.status(status).json({ code: '1000', message: 'OK', data });
  };
  return {
    createStaff: handler('createStaff', 201),
    updateAccount: handler('updateAccount', 200, true),
    createRole: handler('createRole', 201),
    deleteRole: async (req, res) => {
      const data = await service.deleteRole(req.auth, req.params.id);
      res.status(200).json({ code: '1000', message: 'OK', data });
    },
    replacePermissions: handler('replacePermissions', 200, true),
    updateRoleSessionPolicy: handler('updateRoleSessionPolicy', 200, true),
  };
}
module.exports = { createAdministrationWriteController };
