"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Plus, Users, UserPlus, Briefcase, IndianRupee, Search } from "lucide-react";
import { toast } from "sonner";
import { LoadingSkeleton } from "@/components/shared/LoadingSkeleton";
import { PeopleSubNav } from "@/components/people/PeopleSubNav";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { AddEmployeeModal } from "@/components/hr/AddEmployeeModal";

interface Employee {
  id: string;
  employeeId: string;
  firstName: string;
  lastName: string;
  designation: string;
  department: string;
  status: string;
  createdAt: string;
}

export default function HRPage() {
  const { data: session } = useSession();
  const role = (session?.user as any)?.role;
  const [peopleEnabled, setPeopleEnabled] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  useEffect(() => {
    if (role !== "SUPER_ADMIN") return;
    fetch("/api/v2/people/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.enabled) setPeopleEnabled(true);
      })
      .catch(() => {});
  }, [role]);

  const fetchEmployees = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/employees");
      const json = await res.json();
      if (json.success) {
        setEmployees(json.data);
      } else {
        toast.error(json.error || "Failed to fetch employees");
      }
    } catch (err) {
      toast.error("Network error fetching employees");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEmployees();
  }, []);

  const filtered = employees.filter(e => 
    `${e.firstName} ${e.lastName}`.toLowerCase().includes(search.toLowerCase()) ||
    e.employeeId.toLowerCase().includes(search.toLowerCase()) ||
    e.department.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) return <LoadingSkeleton type="table" />;

  return (
    <div className="space-y-6">
      {peopleEnabled && <PeopleSubNav />}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy">Full-Time Staff &amp; Payroll</h1>
          <p className="text-sm text-gray-500">Manage full-time employees, designations, and salaries.</p>
        </div>
        <Button 
          onClick={() => setIsAddModalOpen(true)}
          className="bg-brand text-white hover:bg-brand-dark gap-2"
        >
          <UserPlus className="w-4 h-4" /> Add Employee
        </Button>
      </div>

      <AddEmployeeModal 
        open={isAddModalOpen} 
        onOpenChange={setIsAddModalOpen} 
        onSuccess={fetchEmployees}
      />

      {/* Stats Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-blue-50 flex items-center justify-center text-blue-600">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm text-gray-500 font-medium">Total Employees</p>
            <h3 className="text-2xl font-bold text-navy">{employees.length}</h3>
          </div>
        </div>
        <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-orange-50 flex items-center justify-center text-orange-600">
            <Briefcase className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm text-gray-500 font-medium">Departments</p>
            <h3 className="text-2xl font-bold text-navy">
              {new Set(employees.map(e => e.department)).size}
            </h3>
          </div>
        </div>
        <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-green-50 flex items-center justify-center text-green-600">
            <IndianRupee className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm text-gray-500 font-medium">Monthly Payroll</p>
            <h3 className="text-2xl font-bold text-navy">₹0.00</h3>
          </div>
        </div>
      </div>

      {/* Employees Table Section */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-50 flex flex-col sm:flex-row justify-between gap-4">
          <div className="relative max-w-sm w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <Input 
              placeholder="Search employees..." 
              className="pl-9 min-h-[40px]"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="min-h-[40px] flex-1 sm:flex-none">Filter</Button>
            <Button variant="outline" size="sm" className="min-h-[40px] flex-1 sm:flex-none">Export</Button>
          </div>
        </div>

        {/* Mobile View (< 768px): Touch-Friendly Employee Cards */}
        <div className="md:hidden p-3 space-y-3">
          {filtered.map((e) => (
            <div
              key={e.id}
              className="bg-white border border-gray-200 rounded-xl p-4 shadow-2xs space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-bold text-navy text-sm">{e.firstName} {e.lastName}</h4>
                  <span className="font-mono text-xs text-gray-500 font-semibold">{e.employeeId}</span>
                </div>
                <Badge variant={e.status === "ACTIVE" ? "success" : "secondary"}>
                  {e.status}
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-gray-100 text-gray-600">
                <div>
                  <span className="text-gray-400 block text-[10px] uppercase font-semibold">Designation</span>
                  <span className="font-medium text-navy">{e.designation || "-"}</span>
                </div>
                <div>
                  <span className="text-gray-400 block text-[10px] uppercase font-semibold">Department</span>
                  <span className="font-medium text-navy">{e.department || "-"}</span>
                </div>
              </div>

              <div className="pt-2 border-t border-gray-100 flex justify-end">
                <Button variant="outline" size="sm" className="min-h-[38px] w-full text-xs">
                  Edit Details
                </Button>
              </div>
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="py-12 text-center text-gray-500 text-xs">
              No employees found matching your search.
            </div>
          )}
        </div>

        {/* Desktop View (>= 768px): Structured Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-gray-50 text-gray-500 text-xs font-semibold uppercase tracking-wider">
                <th className="px-6 py-4">ID</th>
                <th className="px-6 py-4">Employee</th>
                <th className="px-6 py-4">Designation</th>
                <th className="px-6 py-4">Department</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filtered.map((e) => (
                <tr key={e.id} className="hover:bg-gray-50/50 transition-colors">
                  <td className="px-6 py-4 text-sm font-medium text-navy">{e.employeeId}</td>
                  <td className="px-6 py-4 text-sm">
                    <div className="font-semibold text-navy">{e.firstName} {e.lastName}</div>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-600">{e.designation}</td>
                  <td className="px-6 py-4 text-sm text-gray-600">{e.department}</td>
                  <td className="px-6 py-4 text-sm">
                    <Badge variant={e.status === "ACTIVE" ? "success" : "secondary"}>
                      {e.status}
                    </Badge>
                  </td>
                  <td className="px-6 py-4 text-sm text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="sm">Edit</Button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-gray-500">
                    No employees found matching your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
