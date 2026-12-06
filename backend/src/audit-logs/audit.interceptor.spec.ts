import { describeRoute } from './audit.interceptor.js';

describe('describeRoute', () => {
  it('derives entity and action from the route', () => {
    expect(describeRoute('POST', '/api/v1/customers')).toEqual({ entity: 'customers', action: 'customers.create' });
    expect(describeRoute('PATCH', '/api/v1/customers/:id')).toEqual({ entity: 'customers', action: 'customers.update' });
    expect(describeRoute('POST', '/api/v1/loan-applications/:id/approve')).toEqual({ entity: 'loan-applications', action: 'loan-applications.approve' });
  });
});
