import React, { useState, useEffect } from 'react';
import { Clock, LogIn, LogOut, Users, Download, MapPin, CheckCircle, AlertCircle, Settings, Plus, Building2, Trash2, Edit2, Eye, EyeOff, X, Save } from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { getFirestore, collection, addDoc, getDocs, query, where, orderBy, deleteDoc, doc, updateDoc, getDoc } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: "AIzaSyAUk-tpzaZ8149WnvnxkZU_7YHfgQPMEzg",
  authDomain: "worktime-app-8a167.firebaseapp.com",
  projectId: "worktime-app-8a167",
  storageBucket: "worktime-app-8a167.firebasestorage.app",
  messagingSenderId: "35793969596",
  appId: "1:35793969596:web:794d9de5564c186dda0bb9",
  measurementId: "G-F0YLNZ526D"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const SUPER_ADMIN = {
  email: 'admin@worktime.sk',
  password: 'admin123',
  role: 'superadmin'
};

export default function WorktimeApp() {
  const [user, setUser] = useState(null);
  const [view, setView] = useState('login');
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [currentLocation, setCurrentLocation] = useState(null);
  const [companies, setCompanies] = useState([]);
  const [users, setUsers] = useState([]);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState([]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setCurrentLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude
          });
        },
        (error) => console.log('GPS nedostupné:', error)
      );
    }
  }, []);

  useEffect(() => {
    if (user) {
      loadData();
    }
  }, [user]);

  // Načítaj offline queue z localStorage pri štarte
  useEffect(() => {
    try {
      const stored = localStorage.getItem('offline_queue');
      if (stored) {
        const queue = JSON.parse(stored);
        setOfflineQueue(queue);
      }
    } catch (error) {
      console.error('Chyba načítania offline queue:', error);
      localStorage.removeItem('offline_queue');
    }
  }, []);

  // Auto-sync offline záznamov každých 30s
  useEffect(() => {
    const syncOfflineRecords = async () => {
      if (!isOnline || offlineQueue.length === 0) return;
      
      const synced = [];
      const queue = [...offlineQueue];
      
      for (const record of queue) {
        try {
          const { localId, synced: _, ...recordData } = record;
          await addDoc(collection(db, 'attendance'), recordData);
          synced.push(localId);
        } catch (error) {
          console.error('Sync failed for:', record.localId);
        }
      }
      
      if (synced.length > 0) {
        const newQueue = queue.filter(r => !synced.includes(r.localId));
        setOfflineQueue(newQueue);
        localStorage.setItem('offline_queue', JSON.stringify(newQueue));
        if (user) loadData();
      }
    };

    // Sync ihneď ak je online a má záznamy
    if (isOnline && offlineQueue.length > 0) {
      syncOfflineRecords();
    }

    // Sync každých 30 sekúnd
    const interval = setInterval(syncOfflineRecords, 30000);
    return () => clearInterval(interval);
  }, [isOnline, offlineQueue, user]);

  const loadData = async () => {
    setLoading(true);
    try {
      if (user.role === 'superadmin') {
        const companiesSnap = await getDocs(collection(db, 'companies'));
        setCompanies(companiesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
        
        const usersSnap = await getDocs(collection(db, 'users'));
        setUsers(usersSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      } else if (user.role === 'admin') {
        const companyDoc = await getDoc(doc(db, 'companies', user.companyId));
        if (companyDoc.exists()) {
          setCompanies([{ id: companyDoc.id, ...companyDoc.data() }]);
        }
        
        const usersSnap = await getDocs(query(collection(db, 'users'), where('companyId', '==', user.companyId)));
        setUsers(usersSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      }

      let recordsQuery;
      if (user.role === 'superadmin') {
        recordsQuery = query(collection(db, 'attendance'), orderBy('timestamp', 'desc'));
      } else if (user.role === 'admin') {
        recordsQuery = query(collection(db, 'attendance'), where('companyId', '==', user.companyId), orderBy('timestamp', 'desc'));
      } else {
        recordsQuery = query(collection(db, 'attendance'), where('userId', '==', user.id), orderBy('timestamp', 'desc'));
      }
      const recordsSnap = await getDocs(recordsQuery);
      setRecords(recordsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    } catch (error) {
      console.error('Chyba načítavania:', error);
    }
    setLoading(false);
  };

  const handleLogin = async (email, password) => {
    setLoading(true);
    try {
      if (email === SUPER_ADMIN.email && password === SUPER_ADMIN.password) {
        setUser({ ...SUPER_ADMIN, id: 'superadmin' });
        setView('superadmin');
        setLoading(false);
        return;
      }

      const usersSnap = await getDocs(query(collection(db, 'users'), where('email', '==', email)));
      
      if (usersSnap.empty) {
        alert('Používateľ neexistuje');
        setLoading(false);
        return;
      }

      const userData = { id: usersSnap.docs[0].id, ...usersSnap.docs[0].data() };
      
      // OPRAVA: trim oboch hesiel + debug
      const dbPassword = (userData.password || '').toString().trim();
      const inputPassword = (password || '').toString().trim();
      
      console.log('DB heslo:', dbPassword, 'Dĺžka:', dbPassword.length);
      console.log('Zadané heslo:', inputPassword, 'Dĺžka:', inputPassword.length);
      
      if (dbPassword !== inputPassword) {
        alert(`Nesprávne heslo.\n\nDB: "${dbPassword}"\nZadané: "${inputPassword}"`);
        setLoading(false);
        return;
      }

      setUser(userData);
      setView(userData.role === 'admin' ? 'admin' : 'employee');
    } catch (error) {
      alert('Chyba prihlásenia: ' + error.message);
    }
    setLoading(false);
  };

  const handleLogout = () => {
    setUser(null);
    setView('login');
    setCompanies([]);
    setUsers([]);
    setRecords([]);
  };

  const addCompany = async (companyData) => {
    setLoading(true);
    try {
      const docRef = await addDoc(collection(db, 'companies'), {
        name: companyData.name,
        address: companyData.address,
        locations: companyData.locations || [],
        settings: companyData.settings || {
          gpsMode: 'warning',
          checkoutMode: 'manual',
          exportMode: 'manual'
        },
        createdAt: new Date().toISOString()
      });
      
      // OPRAVA: trim hesla pred uložením
      const cleanPassword = (companyData.adminPassword || '').toString().trim();
      console.log('Ukladám admin heslo:', cleanPassword, 'Dĺžka:', cleanPassword.length);
      
      await addDoc(collection(db, 'users'), {
        email: companyData.adminEmail,
        password: cleanPassword,
        name: companyData.adminName,
        role: 'admin',
        companyId: docRef.id
      });

      alert(`Firma vytvorená!\n\nPrihlásenie:\nEmail: ${companyData.adminEmail}\nHeslo: ${cleanPassword}`);
      loadData();
    } catch (error) {
      alert('Chyba: ' + error.message);
    }
    setLoading(false);
  };

  const updateCompany = async (companyId, updates) => {
    setLoading(true);
    try {
      // Ak je adminPassword v updates, najprv updatni heslo admina
      if (updates.adminPassword) {
        const adminQuery = query(
          collection(db, 'users'), 
          where('companyId', '==', companyId),
          where('role', '==', 'admin')
        );
        const adminSnap = await getDocs(adminQuery);
        
        if (!adminSnap.empty) {
          const adminDoc = adminSnap.docs[0];
          await updateDoc(doc(db, 'users', adminDoc.id), {
            password: updates.adminPassword
          });
        }
        
        // Odstrániť adminPassword z company updates
        delete updates.adminPassword;
      }
      
      // Updatni firmu
      if (Object.keys(updates).length > 0) {
        await updateDoc(doc(db, 'companies', companyId), updates);
      }
      
      alert('Firma aktualizovaná!');
      loadData();
    } catch (error) {
      alert('Chyba: ' + error.message);
    }
    setLoading(false);
  };

  const deleteCompany = async (companyId) => {
    if (!confirm('Naozaj vymazať túto firmu? Vymaže sa aj admin a všetci zamestnanci!')) return;
    
    setLoading(true);
    try {
      await deleteDoc(doc(db, 'companies', companyId));
      
      const companyUsers = await getDocs(query(collection(db, 'users'), where('companyId', '==', companyId)));
      for (const userDoc of companyUsers.docs) {
        await deleteDoc(doc(db, 'users', userDoc.id));
      }
      
      alert('Firma vymazaná!');
      loadData();
    } catch (error) {
      alert('Chyba: ' + error.message);
    }
    setLoading(false);
  };

  const addEmployee = async (employeeData) => {
    setLoading(true);
    try {
      const cleanPassword = (employeeData.password || '').toString().trim();
      
      await addDoc(collection(db, 'users'), {
        ...employeeData,
        password: cleanPassword,
        role: 'employee',
        companyId: user.companyId
      });
      alert(`Zamestnanec pridaný!\n\nPrihlásenie:\nEmail: ${employeeData.email}\nHeslo: ${cleanPassword}`);
      loadData();
    } catch (error) {
      alert('Chyba: ' + error.message);
    }
    setLoading(false);
  };

  const updateEmployee = async (userId, updates) => {
    setLoading(true);
    try {
      // Ak sa updatuje heslo, trim ho
      if (updates.password) {
        updates.password = updates.password.toString().trim();
      }
      
      await updateDoc(doc(db, 'users', userId), updates);
      alert('Zamestnanec aktualizovaný!');
      loadData();
    } catch (error) {
      alert('Chyba: ' + error.message);
    }
    setLoading(false);
  };

  const deleteEmployee = async (userId) => {
    if (!confirm('Naozaj vymazať tohto zamestnanca?')) return;
    
    setLoading(true);
    try {
      await deleteDoc(doc(db, 'users', userId));
      alert('Zamestnanec vymazaný!');
      loadData();
    } catch (error) {
      alert('Chyba: ' + error.message);
    }
    setLoading(false);
  };

  const recordAttendance = async (type, locationIndex = 0) => {
    if (!currentLocation) {
      alert('GPS poloha nie je dostupná');
      return;
    }

    setLoading(true);
    try {
      const company = companies.find(c => c.id === user.companyId);
      
      // FALLBACK: ak firma nemá locations (stará firma), použiť default
      const locations = company.locations || [{
        name: 'Hlavné pracovisko',
        gps: { lat: 48.1486, lng: 17.1077, radius: 100 }
      }];
      
      const location = locations[locationIndex];
      
      const distance = calculateDistance(
        currentLocation.lat, currentLocation.lng,
        location.gps.lat, location.gps.lng
      );

      const isInZone = distance <= location.gps.radius;

      if (company.settings?.gpsMode === 'strict' && !isInZone) {
        alert(`Nemôžete sa prihlásiť: Ste ${Math.round(distance)}m od pracoviska (povolené ${location.gps.radius}m)`);
        setLoading(false);
        return;
      }

      const attendanceRecord = {
        userId: user.id,
        userName: user.name,
        companyId: user.companyId,
        locationName: location.name,
        type,
        timestamp: new Date().toISOString(),
        gps: currentLocation,
        gpsValid: isInZone,
        gpsDistance: Math.round(distance)
      };

      // OFFLINE REŽIM: pokus sa zapísať do Firebase
      try {
        await addDoc(collection(db, 'attendance'), attendanceRecord);
        // Úspech - načítaj dáta
        loadData();
      } catch (firebaseError) {
        // OFFLINE - ulož do localStorage
        const localId = Date.now() + '_' + Math.random();
        const offlineRecord = { ...attendanceRecord, localId, synced: false };
        
        const newQueue = [...offlineQueue, offlineRecord];
        setOfflineQueue(newQueue);
        localStorage.setItem('offline_queue', JSON.stringify(newQueue));
        
        // Pridaj do lokálnych records aby používateľ videl záznam hneď
        setRecords([offlineRecord, ...records]);
        
        alert('⏳ Offline: Záznam uložený lokálne. Odošle sa keď bude internet.');
      }
    } catch (error) {
      alert('Chyba: ' + error.message);
    }
    setLoading(false);
  };

  const calculateDistance = (lat1, lng1, lat2, lng2) => {
    const R = 6371000;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLng/2) * Math.sin(dLng/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
  };

  const exportToCSV = () => {
    const csv = [
      ['Firma', 'Pracovisko', 'Zamestnanec', 'Typ', 'Dátum', 'Čas', 'GPS Vzdialenosť', 'Platné'],
      ...records.map(r => [
        companies.find(c => c.id === r.companyId)?.name || '',
        r.locationName || '',
        r.userName,
        r.type === 'checkin' ? 'Príchod' : 'Odchod',
        new Date(r.timestamp).toLocaleDateString('sk-SK'),
        new Date(r.timestamp).toLocaleTimeString('sk-SK'),
        r.gpsDistance + 'm',
        r.gpsValid ? 'Áno' : 'Nie'
      ])
    ].map(row => row.join(',')).join('\n');
    
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `dochadzka_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
  };

  if (view === 'login') {
    return <LoginView onLogin={handleLogin} loading={loading} />;
  }

  if (view === 'superadmin') {
    return (
      <SuperAdminView 
        user={user}
        companies={companies}
        users={users}
        onAddCompany={addCompany}
        onUpdateCompany={updateCompany}
        onDeleteCompany={deleteCompany}
        onLogout={handleLogout}
        loading={loading}
      />
    );
  }

  if (view === 'admin') {
    const company = companies.find(c => c.id === user.companyId);
    return (
      <AdminView
        user={user}
        company={company}
        users={users}
        records={records}
        onAddEmployee={addEmployee}
        onUpdateEmployee={updateEmployee}
        onDeleteEmployee={deleteEmployee}
        onUpdateCompany={(updates) => updateCompany(user.companyId, updates)}
        onExport={exportToCSV}
        onLogout={handleLogout}
        loading={loading}
      />
    );
  }

  if (view === 'employee') {
    const company = companies.find(c => c.id === user.companyId);
    return (
      <EmployeeView
        user={user}
        company={company}
        records={records.filter(r => r.userId === user.id)}
        currentLocation={currentLocation}
        onRecord={recordAttendance}
        onLogout={handleLogout}
        isOnline={isOnline}
        loading={loading}
      />
    );
  }

  return null;
}

function LoginView({ onLogin, loading }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    onLogin(email, password);
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontFamily: "'Inter', -apple-system, sans-serif",
      padding: '20px'
    }}>
      <div style={{
        background: 'white',
        borderRadius: '24px',
        padding: '48px',
        maxWidth: '420px',
        width: '100%',
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)'
      }}>
        <div style={{ textAlign: 'center', marginBottom: '32px' }}>
          <Clock size={48} color="#667eea" style={{ marginBottom: '16px' }} />
          <h1 style={{ fontSize: '28px', fontWeight: '700', color: '#1a1a1a', margin: '0 0 8px 0' }}>
            Worktime
          </h1>
          <p style={{ color: '#666', margin: 0 }}>Systém dochádzky</p>
        </div>
        
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: '500' }}>
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              disabled={loading}
              style={{
                width: '100%',
                padding: '12px 16px',
                border: '2px solid #e5e7eb',
                borderRadius: '12px',
                fontSize: '15px',
                boxSizing: 'border-box'
              }}
            />
          </div>

          <div style={{ marginBottom: '24px' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: '500' }}>
              Heslo
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={loading}
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  paddingRight: '45px',
                  border: '2px solid #e5e7eb',
                  borderRadius: '12px',
                  fontSize: '15px',
                  boxSizing: 'border-box'
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{
                  position: 'absolute',
                  right: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '4px'
                }}
              >
                {showPassword ? <EyeOff size={20} color="#666" /> : <Eye size={20} color="#666" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{
              width: '100%',
              padding: '14px',
              background: loading ? '#9ca3af' : '#667eea',
              color: 'white',
              border: 'none',
              borderRadius: '12px',
              fontSize: '16px',
              fontWeight: '600',
              cursor: loading ? 'not-allowed' : 'pointer'
            }}
          >
            {loading ? 'Prihlasovanie...' : 'Prihlásiť sa'}
          </button>
        </form>
        
        <div style={{ marginTop: '24px', padding: '16px', background: '#f8f9fa', borderRadius: '12px', fontSize: '13px', color: '#666' }}>
          <strong>Super Admin:</strong><br/>
          admin@worktime.sk / admin123
        </div>
      </div>
    </div>
  );
}

function SuperAdminView({ user, companies, users, onAddCompany, onUpdateCompany, onDeleteCompany, onLogout, loading }) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingCompany, setEditingCompany] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    address: '',
    locations: [{ name: 'Hlavné pracovisko', gpsLat: '', gpsLng: '', gpsRadius: '100' }],
    adminName: '',
    adminEmail: '',
    adminPassword: ''
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    const locations = formData.locations.map(loc => ({
      name: loc.name,
      gps: {
        lat: parseFloat(loc.gpsLat),
        lng: parseFloat(loc.gpsLng),
        radius: parseInt(loc.gpsRadius)
      }
    }));

    if (editingCompany) {
      const updates = {
        name: formData.name,
        address: formData.address,
        locations
      };
      
      // Ak je vyplnené nové heslo admina, pridaj ho
      if (formData.adminPassword) {
        updates.adminPassword = formData.adminPassword;
      }
      
      onUpdateCompany(editingCompany.id, updates);
      setEditingCompany(null);
    } else {
      onAddCompany({
        name: formData.name,
        address: formData.address,
        locations,
        adminName: formData.adminName,
        adminEmail: formData.adminEmail,
        adminPassword: formData.adminPassword
      });
    }
    
    setFormData({
      name: '', address: '', 
      locations: [{ name: 'Hlavné pracovisko', gpsLat: '', gpsLng: '', gpsRadius: '100' }],
      adminName: '', adminEmail: '', adminPassword: ''
    });
    setShowAddForm(false);
  };

  const startEdit = (company) => {
    setEditingCompany(company);
    setFormData({
      name: company.name,
      address: company.address,
      locations: company.locations.map(loc => ({
        name: loc.name,
        gpsLat: loc.gps.lat.toString(),
        gpsLng: loc.gps.lng.toString(),
        gpsRadius: loc.gps.radius.toString()
      })),
      adminName: '',
      adminEmail: '',
      adminPassword: ''
    });
    setShowAddForm(true);
  };

  const addLocation = () => {
    setFormData({
      ...formData,
      locations: [...formData.locations, { name: '', gpsLat: '', gpsLng: '', gpsRadius: '100' }]
    });
  };

  const updateLocation = (index, field, value) => {
    const newLocations = [...formData.locations];
    newLocations[index][field] = value;
    setFormData({ ...formData, locations: newLocations });
  };

  const removeLocation = (index) => {
    const newLocations = formData.locations.filter((_, i) => i !== index);
    setFormData({ ...formData, locations: newLocations });
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: '#f3f4f6',
      fontFamily: "'Inter', -apple-system, sans-serif",
      padding: '20px'
    }}>
      <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
        <div style={{
          background: 'white',
          borderRadius: '16px',
          padding: '24px',
          marginBottom: '24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '24px', fontWeight: '700' }}>Super Admin Dashboard</h1>
            <p style={{ margin: '4px 0 0 0', color: '#666' }}>{user.email}</p>
          </div>
          <button onClick={onLogout} style={{
            padding: '10px 16px',
            background: '#667eea',
            color: 'white',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer'
          }}>
            Odhlásiť
          </button>
        </div>

        <button 
          onClick={() => {
            setShowAddForm(!showAddForm);
            setEditingCompany(null);
            setFormData({
              name: '', address: '',
              locations: [{ name: 'Hlavné pracovisko', gpsLat: '', gpsLng: '', gpsRadius: '100' }],
              adminName: '', adminEmail: '', adminPassword: ''
            });
          }}
          style={{
            padding: '12px 24px',
            background: '#10b981',
            color: 'white',
            border: 'none',
            borderRadius: '12px',
            cursor: 'pointer',
            marginBottom: '24px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '16px',
            fontWeight: '600'
          }}
        >
          <Plus size={20} />
          {showAddForm ? 'Zrušiť' : 'Pridať firmu'}
        </button>

        {showAddForm && (
          <div style={{
            background: 'white',
            borderRadius: '16px',
            padding: '24px',
            marginBottom: '24px'
          }}>
            <h2 style={{ margin: '0 0 24px 0', fontSize: '20px' }}>
              {editingCompany ? 'Upraviť firmu' : 'Nová firma'}
            </h2>
            <form onSubmit={handleSubmit}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px', marginBottom: '24px' }}>
                <input
                  placeholder="Názov firmy"
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  required
                  style={{ padding: '12px', border: '2px solid #e5e7eb', borderRadius: '8px' }}
                />
                <input
                  placeholder="Adresa"
                  value={formData.address}
                  onChange={(e) => setFormData({...formData, address: e.target.value})}
                  required
                  style={{ padding: '12px', border: '2px solid #e5e7eb', borderRadius: '8px' }}
                />
              </div>

              <h3 style={{ margin: '24px 0 16px 0', fontSize: '18px' }}>Pracoviská</h3>
              {formData.locations.map((loc, index) => (
                <div key={index} style={{
                  padding: '16px',
                  border: '2px solid #e5e7eb',
                  borderRadius: '12px',
                  marginBottom: '16px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                    <h4 style={{ margin: 0 }}>Pracovisko {index + 1}</h4>
                    {formData.locations.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLocation(index)}
                        style={{
                          background: '#ef4444',
                          color: 'white',
                          border: 'none',
                          borderRadius: '6px',
                          padding: '6px 12px',
                          cursor: 'pointer',
                          fontSize: '12px'
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                    <input
                      placeholder="Názov pracoviska"
                      value={loc.name}
                      onChange={(e) => updateLocation(index, 'name', e.target.value)}
                      required
                      style={{ padding: '10px', border: '1px solid #d1d5db', borderRadius: '6px' }}
                    />
                    <input
                      type="number"
                      step="any"
                      placeholder="GPS Latitude"
                      value={loc.gpsLat}
                      onChange={(e) => updateLocation(index, 'gpsLat', e.target.value)}
                      required
                      style={{ padding: '10px', border: '1px solid #d1d5db', borderRadius: '6px' }}
                    />
                    <input
                      type="number"
                      step="any"
                      placeholder="GPS Longitude"
                      value={loc.gpsLng}
                      onChange={(e) => updateLocation(index, 'gpsLng', e.target.value)}
                      required
                      style={{ padding: '10px', border: '1px solid #d1d5db', borderRadius: '6px' }}
                    />
                    <input
                      type="number"
                      placeholder="Radius (m)"
                      value={loc.gpsRadius}
                      onChange={(e) => updateLocation(index, 'gpsRadius', e.target.value)}
                      required
                      style={{ padding: '10px', border: '1px solid #d1d5db', borderRadius: '6px' }}
                    />
                  </div>
                </div>
              ))}
              
              <button
                type="button"
                onClick={addLocation}
                style={{
                  padding: '10px 20px',
                  background: '#3b82f6',
                  color: 'white',
                  border: 'none',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  marginBottom: '24px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <Plus size={16} />
                Pridať pracovisko
              </button>

              {!editingCompany && (
                <>
                  <h3 style={{ margin: '24px 0 16px 0', fontSize: '18px' }}>Admin firmy</h3>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px', marginBottom: '24px' }}>
                    <input
                      placeholder="Meno admina"
                      value={formData.adminName}
                      onChange={(e) => setFormData({...formData, adminName: e.target.value})}
                      required={!editingCompany}
                      style={{ padding: '12px', border: '2px solid #e5e7eb', borderRadius: '8px' }}
                    />
                    <input
                      type="email"
                      placeholder="Email admina"
                      value={formData.adminEmail}
                      onChange={(e) => setFormData({...formData, adminEmail: e.target.value})}
                      required={!editingCompany}
                      style={{ padding: '12px', border: '2px solid #e5e7eb', borderRadius: '8px' }}
                    />
                    <input
                      type="text"
                      placeholder="Heslo admina"
                      value={formData.adminPassword}
                      onChange={(e) => setFormData({...formData, adminPassword: e.target.value})}
                      required={!editingCompany}
                      style={{ padding: '12px', border: '2px solid #e5e7eb', borderRadius: '8px' }}
                    />
                  </div>
                </>
              )}

              {editingCompany && (
                <>
                  <h3 style={{ margin: '24px 0 16px 0', fontSize: '18px' }}>Zmeniť heslo admina (voliteľné)</h3>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px', marginBottom: '24px' }}>
                    <input
                      type="text"
                      placeholder="Nové heslo admina (nechaj prázdne ak nechceš meniť)"
                      value={formData.adminPassword}
                      onChange={(e) => setFormData({...formData, adminPassword: e.target.value})}
                      style={{ padding: '12px', border: '2px solid #e5e7eb', borderRadius: '8px' }}
                    />
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={loading}
                style={{
                  padding: '12px 24px',
                  background: loading ? '#9ca3af' : '#10b981',
                  color: 'white',
                  border: 'none',
                  borderRadius: '8px',
                  cursor: loading ? 'not-allowed' : 'pointer',
                  fontSize: '16px',
                  fontWeight: '600'
                }}
              >
                {loading ? 'Ukladám...' : (editingCompany ? 'Uložiť zmeny' : 'Vytvoriť firmu')}
              </button>
            </form>
          </div>
        )}

        <div style={{
          background: 'white',
          borderRadius: '16px',
          padding: '24px'
        }}>
          <h2 style={{ margin: '0 0 16px 0', fontSize: '18px' }}>Firmy ({companies.length})</h2>
          
          {companies.length === 0 ? (
            <p style={{ color: '#9ca3af', textAlign: 'center', padding: '48px' }}>
              Žiadne firmy
            </p>
          ) : (
            <div style={{ display: 'grid', gap: '16px' }}>
              {companies.map(company => {
                const admin = users.find(u => u.companyId === company.id && u.role === 'admin');
                return (
                  <div key={company.id} style={{
                    padding: '20px',
                    border: '2px solid #e5e7eb',
                    borderRadius: '12px'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '16px' }}>
                      <div style={{ flex: 1 }}>
                        <h3 style={{ margin: '0 0 8px 0', fontSize: '18px', fontWeight: '600' }}>
                          {company.name}
                        </h3>
                        <p style={{ margin: '0 0 12px 0', fontSize: '14px', color: '#666' }}>
                          📍 {company.address}
                        </p>
                        
                        <div style={{ marginBottom: '12px' }}>
                          <strong style={{ fontSize: '14px', color: '#374151' }}>Pracoviská ({company.locations?.length || 0}):</strong>
                          {company.locations?.map((loc, idx) => (
                            <div key={idx} style={{
                              marginTop: '8px',
                              padding: '8px 12px',
                              background: '#f9fafb',
                              borderRadius: '6px',
                              fontSize: '13px'
                            }}>
                              <strong>{loc.name}</strong><br/>
                              GPS: {loc.gps.lat}, {loc.gps.lng} • Radius: {loc.gps.radius}m
                            </div>
                          ))}
                        </div>

                        {admin && (
                          <div style={{
                            padding: '12px',
                            background: '#eff6ff',
                            borderRadius: '8px',
                            fontSize: '14px'
                          }}>
                            <strong>Admin firmy:</strong><br/>
                            Meno: {admin.name}<br/>
                            Email: {admin.email}<br/>
                            Heslo: <span style={{ fontFamily: 'monospace', background: '#dbeafe', padding: '2px 6px', borderRadius: '4px' }}>{admin.password}</span>
                          </div>
                        )}
                      </div>
                      
                      <div style={{ display: 'flex', gap: '8px', marginLeft: '16px' }}>
                        <button
                          onClick={() => startEdit(company)}
                          style={{
                            padding: '8px 12px',
                            background: '#3b82f6',
                            color: 'white',
                            border: 'none',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          <Edit2 size={16} />
                          Upraviť
                        </button>
                        <button
                          onClick={() => onDeleteCompany(company.id)}
                          style={{
                            padding: '8px 12px',
                            background: '#ef4444',
                            color: 'white',
                            border: 'none',
                            borderRadius: '6px',
                            cursor: 'pointer'
                          }}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function AdminView({ user, company, users, records, onAddEmployee, onUpdateEmployee, onDeleteEmployee, onUpdateCompany, onExport, onLogout, loading }) {
  const [showAddEmployee, setShowAddEmployee] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [employeeData, setEmployeeData] = useState({ name: '', email: '', password: '' });

  const handleEmployeeSubmit = (e) => {
    e.preventDefault();
    if (editingEmployee) {
      onUpdateEmployee(editingEmployee.id, employeeData);
      setEditingEmployee(null);
    } else {
      onAddEmployee(employeeData);
    }
    setEmployeeData({ name: '', email: '', password: '' });
    setShowAddEmployee(false);
  };

  const startEditEmployee = (emp) => {
    setEditingEmployee(emp);
    setEmployeeData({ name: emp.name, email: emp.email, password: emp.password });
    setShowAddEmployee(true);
  };

  const employees = users.filter(u => u.role === 'employee');

  return (
    <div style={{
      minHeight: '100vh',
      background: '#f3f4f6',
      fontFamily: "'Inter', -apple-system, sans-serif",
      padding: '20px'
    }}>
      <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
        <div style={{
          background: 'white',
          borderRadius: '16px',
          padding: '24px',
          marginBottom: '24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '24px', fontWeight: '700' }}>{company?.name || 'Dashboard'}</h1>
            <p style={{ margin: '4px 0 0 0', color: '#666' }}>{user.name} • {user.email}</p>
          </div>
          <div style={{ display: 'flex', gap: '12px' }}>
            <button onClick={() => setShowSettings(!showSettings)} style={{
              padding: '10px 16px',
              background: '#f3f4f6',
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}>
              <Settings size={18} />
              Nastavenia
            </button>
            <button onClick={onLogout} style={{
              padding: '10px 16px',
              background: '#667eea',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer'
            }}>
              Odhlásiť
            </button>
          </div>
        </div>

        {showSettings && company && (
          <div style={{ background: 'white', borderRadius: '16px', padding: '24px', marginBottom: '24px' }}>
            <h2 style={{ margin: '0 0 16px 0' }}>Nastavenia firmy</h2>
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500' }}>GPS Režim:</label>
              <select
                value={company.settings?.gpsMode || 'warning'}
                onChange={(e) => onUpdateCompany({
                  settings: { ...company.settings, gpsMode: e.target.value }
                })}
                style={{
                  padding: '10px',
                  border: '2px solid #e5e7eb',
                  borderRadius: '8px',
                  fontSize: '15px'
                }}
              >
                <option value="warning">Varovanie (povoliť mimo zóny)</option>
                <option value="strict">Strict (blokovať mimo zóny)</option>
              </select>
            </div>
          </div>
        )}

        <button 
          onClick={() => {
            setShowAddEmployee(!showAddEmployee);
            setEditingEmployee(null);
            setEmployeeData({ name: '', email: '', password: '' });
          }}
          style={{
            padding: '12px 24px',
            background: '#10b981',
            color: 'white',
            border: 'none',
            borderRadius: '12px',
            cursor: 'pointer',
            marginBottom: '24px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '16px',
            fontWeight: '600'
          }}
        >
          <Plus size={20} />
          {showAddEmployee ? 'Zrušiť' : 'Pridať zamestnanca'}
        </button>

        {showAddEmployee && (
          <div style={{ background: 'white', borderRadius: '16px', padding: '24px', marginBottom: '24px' }}>
            <h2 style={{ margin: '0 0 16px 0' }}>
              {editingEmployee ? 'Upraviť zamestnanca' : 'Nový zamestnanec'}
            </h2>
            <form onSubmit={handleEmployeeSubmit}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px', marginBottom: '16px' }}>
                <input
                  placeholder="Meno"
                  value={employeeData.name}
                  onChange={(e) => setEmployeeData({...employeeData, name: e.target.value})}
                  required
                  style={{ padding: '12px', border: '2px solid #e5e7eb', borderRadius: '8px' }}
                />
                <input
                  type="email"
                  placeholder="Email"
                  value={employeeData.email}
                  onChange={(e) => setEmployeeData({...employeeData, email: e.target.value})}
                  required
                  style={{ padding: '12px', border: '2px solid #e5e7eb', borderRadius: '8px' }}
                />
                <input
                  type="text"
                  placeholder="Heslo (viditeľné)"
                  value={employeeData.password}
                  onChange={(e) => setEmployeeData({...employeeData, password: e.target.value})}
                  required
                  style={{ padding: '12px', border: '2px solid #e5e7eb', borderRadius: '8px' }}
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                style={{
                  padding: '12px 24px',
                  background: loading ? '#9ca3af' : '#10b981',
                  color: 'white',
                  border: 'none',
                  borderRadius: '8px',
                  cursor: loading ? 'not-allowed' : 'pointer'
                }}
              >
                {loading ? 'Ukladám...' : (editingEmployee ? 'Uložiť zmeny' : 'Pridať')}
              </button>
            </form>
          </div>
        )}

        <div style={{ background: 'white', borderRadius: '16px', padding: '24px', marginBottom: '24px' }}>
          <h2 style={{ margin: '0 0 16px 0' }}>Zamestnanci ({employees.length})</h2>
          <div style={{ display: 'grid', gap: '12px' }}>
            {employees.map(emp => (
              <div key={emp.id} style={{
                padding: '16px',
                background: '#f9fafb',
                borderRadius: '8px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: '600', marginBottom: '4px' }}>{emp.name}</div>
                  <div style={{ fontSize: '14px', color: '#666' }}>
                    Email: {emp.email}<br/>
                    Heslo: <span style={{ fontFamily: 'monospace', background: '#e5e7eb', padding: '2px 6px', borderRadius: '4px' }}>{emp.password}</span>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={() => startEditEmployee(emp)}
                    style={{
                      padding: '8px 12px',
                      background: '#3b82f6',
                      color: 'white',
                      border: 'none',
                      borderRadius: '6px',
                      cursor: 'pointer'
                    }}
                  >
                    <Edit2 size={16} />
                  </button>
                  <button
                    onClick={() => onDeleteEmployee(emp.id)}
                    style={{
                      padding: '8px 12px',
                      background: '#ef4444',
                      color: 'white',
                      border: 'none',
                      borderRadius: '6px',
                      cursor: 'pointer'
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ background: 'white', borderRadius: '16px', padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '16px' }}>
            <h2 style={{ margin: 0 }}>Dochádzka</h2>
            <button onClick={onExport} style={{
              padding: '10px 16px',
              background: '#10b981',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}>
              <Download size={18} />
              Export CSV
            </button>
          </div>
          
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #e5e7eb' }}>
                  <th style={{ padding: '12px', textAlign: 'left', fontSize: '14px', fontWeight: '600', color: '#6b7280' }}>Zamestnanec</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontSize: '14px', fontWeight: '600', color: '#6b7280' }}>Pracovisko</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontSize: '14px', fontWeight: '600', color: '#6b7280' }}>Typ</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontSize: '14px', fontWeight: '600', color: '#6b7280' }}>Dátum & Čas</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontSize: '14px', fontWeight: '600', color: '#6b7280' }}>GPS</th>
                </tr>
              </thead>
              <tbody>
                {records.slice(0, 50).map(record => (
                  <tr key={record.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                    <td style={{ padding: '16px', fontSize: '14px' }}>{record.userName}</td>
                    <td style={{ padding: '16px', fontSize: '14px' }}>{record.locationName}</td>
                    <td style={{ padding: '16px' }}>
                      <span style={{
                        padding: '4px 12px',
                        borderRadius: '12px',
                        fontSize: '12px',
                        fontWeight: '500',
                        background: record.type === 'checkin' ? '#d1fae5' : '#fee2e2',
                        color: record.type === 'checkin' ? '#065f46' : '#991b1b'
                      }}>
                        {record.type === 'checkin' ? 'Príchod' : 'Odchod'}
                      </span>
                    </td>
                    <td style={{ padding: '16px', fontSize: '14px' }}>
                      {new Date(record.timestamp).toLocaleString('sk-SK')}
                    </td>
                    <td style={{ padding: '16px', fontSize: '13px', color: record.gpsValid ? '#059669' : '#dc2626' }}>
                      {record.gpsDistance}m
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function EmployeeView({ user, company, records, currentLocation, onRecord, onLogout, isOnline, loading }) {
  const [selectedLocation, setSelectedLocation] = useState(0);
  
  const todayRecords = records.filter(r => 
    new Date(r.timestamp).toDateString() === new Date().toDateString()
  );
  const lastCheckin = [...todayRecords].reverse().find(r => r.type === 'checkin');
  const lastCheckout = [...todayRecords].reverse().find(r => r.type === 'checkout');
  const isCheckedIn = lastCheckin && (!lastCheckout || new Date(lastCheckin.timestamp) > new Date(lastCheckout.timestamp));

  const getGPSStatus = () => {
    if (!currentLocation || !company || !company.locations || !company.locations[selectedLocation]) {
      return { valid: false, text: 'GPS nedostupné', distance: 0 };
    }
    
    const location = company.locations[selectedLocation];
    const R = 6371000;
    const dLat = (location.gps.lat - currentLocation.lat) * Math.PI / 180;
    const dLng = (location.gps.lng - currentLocation.lng) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(currentLocation.lat * Math.PI / 180) * Math.cos(location.gps.lat * Math.PI / 180) *
              Math.sin(dLng/2) * Math.sin(dLng/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    const distance = Math.round(R * c);
    
    const valid = distance <= location.gps.radius;
    return {
      valid,
      distance,
      text: valid ? 'V pracovnej zóne' : `Mimo zóny (${distance}m)`
    };
  };

  const gpsStatus = getGPSStatus();

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      fontFamily: "'Inter', -apple-system, sans-serif",
      padding: '20px'
    }}>
      <div style={{ maxWidth: '480px', margin: '0 auto' }}>
        <div style={{ 
          background: 'white', 
          borderRadius: '24px', 
          padding: '24px',
          marginBottom: '20px'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '20px', fontWeight: '600' }}>{user.name}</h2>
              <p style={{ margin: '4px 0 0 0', fontSize: '14px', color: '#666' }}>{company?.name || ''}</p>
            </div>
            <button onClick={onLogout} style={{
              background: 'none',
              border: 'none',
              color: '#667eea',
              cursor: 'pointer',
              fontSize: '14px',
              fontWeight: '500'
            }}>
              Odhlásiť
            </button>
          </div>
          
          <div style={{ 
            display: 'flex', 
            alignItems: 'center', 
            gap: '8px',
            padding: '12px',
            background: isOnline ? '#f0fdf4' : '#fef2f2',
            borderRadius: '12px',
            fontSize: '14px'
          }}>
            <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: isOnline ? '#10b981' : '#ef4444' }} />
            <span style={{ color: isOnline ? '#059669' : '#dc2626' }}>
              {isOnline ? 'Online' : 'Offline režim'}
            </span>
          </div>
        </div>

        {company && company.locations && company.locations.length > 1 && (
          <div style={{
            background: 'white',
            borderRadius: '24px',
            padding: '20px',
            marginBottom: '20px'
          }}>
            <label style={{ display: 'block', marginBottom: '12px', fontWeight: '600' }}>Vyberte pracovisko:</label>
            <select
              value={selectedLocation}
              onChange={(e) => setSelectedLocation(parseInt(e.target.value))}
              style={{
                width: '100%',
                padding: '12px',
                border: '2px solid #e5e7eb',
                borderRadius: '12px',
                fontSize: '15px'
              }}
            >
              {company.locations.map((loc, idx) => (
                <option key={idx} value={idx}>{loc.name}</option>
              ))}
            </select>
          </div>
        )}

        <div style={{
          background: 'white',
          borderRadius: '24px',
          padding: '32px',
          marginBottom: '20px',
          textAlign: 'center'
        }}>
          <Clock size={64} color="#667eea" style={{ marginBottom: '16px' }} />
          <h3 style={{ fontSize: '24px', fontWeight: '700', margin: '0 0 8px 0' }}>
            {new Date().toLocaleTimeString('sk-SK', { hour: '2-digit', minute: '2-digit' })}
          </h3>
          <p style={{ color: '#666', margin: '0 0 24px 0' }}>
            {new Date().toLocaleDateString('sk-SK', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>

          {currentLocation && (
            <div style={{
              padding: '12px',
              background: gpsStatus.valid ? '#f0fdf4' : '#fef2f2',
              borderRadius: '12px',
              marginBottom: '24px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '14px'
            }}>
              <MapPin size={16} />
              <span style={{ color: gpsStatus.valid ? '#059669' : '#dc2626' }}>
                {gpsStatus.text}
              </span>
            </div>
          )}

          <div style={{ display: 'flex', gap: '12px' }}>
            <button 
              onClick={() => onRecord('checkin', selectedLocation)}
              disabled={isCheckedIn || loading}
              style={{
                flex: 1,
                padding: '16px',
                background: (isCheckedIn || loading) ? '#e5e7eb' : '#10b981',
                color: (isCheckedIn || loading) ? '#9ca3af' : 'white',
                border: 'none',
                borderRadius: '16px',
                fontSize: '16px',
                fontWeight: '600',
                cursor: (isCheckedIn || loading) ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px'
              }}
            >
              <LogIn size={20} />
              Príchod
            </button>

            <button 
              onClick={() => onRecord('checkout', selectedLocation)}
              disabled={!isCheckedIn || loading}
              style={{
                flex: 1,
                padding: '16px',
                background: (!isCheckedIn || loading) ? '#e5e7eb' : '#ef4444',
                color: (!isCheckedIn || loading) ? '#9ca3af' : 'white',
                border: 'none',
                borderRadius: '16px',
                fontSize: '16px',
                fontWeight: '600',
                cursor: (!isCheckedIn || loading) ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px'
              }}
            >
              <LogOut size={20} />
              Odchod
            </button>
          </div>
        </div>

        <div style={{
          background: 'white',
          borderRadius: '24px',
          padding: '24px'
        }}>
          <h4 style={{ margin: '0 0 16px 0', fontSize: '18px', fontWeight: '600' }}>Dnes</h4>
          {todayRecords.length === 0 ? (
            <p style={{ color: '#666', textAlign: 'center', margin: '24px 0' }}>Žiadne záznamy</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {[...todayRecords].reverse().map(record => (
                <div key={record.id} style={{
                  padding: '16px',
                  background: '#f9fafb',
                  borderRadius: '12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {record.type === 'checkin' ? (
                      <LogIn size={20} color="#10b981" />
                    ) : (
                      <LogOut size={20} color="#ef4444" />
                    )}
                    <div>
                      <div style={{ fontWeight: '600', fontSize: '15px' }}>
                        {record.type === 'checkin' ? 'Príchod' : 'Odchod'}
                      </div>
                      <div style={{ fontSize: '13px', color: '#666' }}>
                        {new Date(record.timestamp).toLocaleTimeString('sk-SK')} • {record.locationName}
                      </div>
                    </div>
                  </div>
                  <div>
                    {record.gpsValid ? (
                      <CheckCircle size={20} color="#10b981" />
                    ) : (
                      <AlertCircle size={20} color="#f59e0b" />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
