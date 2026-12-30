import { useState, useEffect } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { getCurrentUser, isAdmin, canModerate } from "./auth";
import Navbar from "./Navbar";
import Home from "./Home";
import Login from "./Login";
import Signup from "./Signup";
import ForgotPassword from "./ForgotPassword";
import VerifyEmail from "./VerifyEmail";
import ResetPassword from "./ResetPassword";
import Profile from "./Profile";
import EditProfile from "./EditProfile";
import SchoolVerification from "./SchoolVerification";
import Settings from "./Settings";
import AdminVerifications from "./AdminVerifications";
import PostPage from "./PostPage";
import NewPost from "./NewPost";
import MyPosts from "./MyPosts";
import EditPost from "./EditPost";
import ModerationQueue from "./ModerationQueue";
import ModerationReview from "./ModerationReview";
import AdminModerators from "./AdminModerators";
import UserProfile from "./UserProfile";
import { UserContext } from "./UserContext";
import OrganizationPage from "./OrganizationPage";
import SearchPage from "./SearchPage";
import SavedPage from "./SavedPage";
import ReportQueue from "./ReportQueue";
import BlockedUsers from "./BlockedUsers";

function App() {
  // "user" is the logged-in user, or null if nobody is logged in.
  // We pass it down to the pages as props.
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Runs once when the app opens: ask the server who is logged in.
  useEffect(() => {
    getCurrentUser().then((u) => {
      setUser(u);
      setLoading(false);
    });
  }, []);

  // Don't draw the routes yet, or a logged-in person would be sent to /login.
  if (loading) return <p>Loading...</p>;

  return (
    <UserContext.Provider value={user}>
      <Navbar user={user} setUser={setUser} />
      <Routes>
        <Route path="/" element={<Home user={user} />} />

        {/* Pages for people who are NOT logged in */}
        <Route path="/login" element={user ? <Navigate to="/profile" /> : <Login setUser={setUser} />} />
        <Route path="/signup" element={user ? <Navigate to="/profile" /> : <Signup setUser={setUser} />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/verify-email" element={<VerifyEmail />} />

        {/* Pages only for logged-in people. If not logged in, go to /login */}
        <Route path="/profile" element={user ? <Profile user={user} /> : <Navigate to="/login" />} />
        <Route path="/edit-profile" element={user ? <EditProfile user={user} setUser={setUser} /> : <Navigate to="/login" />} />
        <Route path="/school" element={user ? <SchoolVerification user={user} setUser={setUser} /> : <Navigate to="/login" />} />
        <Route path="/settings" element={user ? <Settings user={user} setUser={setUser} /> : <Navigate to="/login" />} />
        <Route path="/moderation" element={user && canModerate(user) ? <ModerationQueue user={user} /> : <Navigate to="/" />} />
        <Route path="/moderation/:id" element={user && canModerate(user) ? <ModerationReview /> : <Navigate to="/" />} />

        <Route path="/posts/:id" element={user ? <PostPage user={user} /> : <Navigate to="/login" />} />
        <Route path="/posts/new" element={user ? <NewPost user={user} /> : <Navigate to="/login" />} />
        <Route path="/my-posts" element={user ? <MyPosts /> : <Navigate to="/login" />} />
        <Route path="/posts/:id/edit" element={user ? <EditPost user={user} /> : <Navigate to="/login" />} />
        <Route path="/u/:username" element={<UserProfile me={user} />} />
        <Route path="/organizations/:code" element={user ? <OrganizationPage /> : <Navigate to="/login" />} />
        <Route path="/search" element={user ? <SearchPage /> : <Navigate to="/login" />} />
        <Route path="/saved" element={user ? <SavedPage /> : <Navigate to="/login" />} />
        <Route path="/moderation/reports" element={user && canModerate(user) ? <ReportQueue user={user} /> : <Navigate to="/" />} />
        <Route path="/settings/blocked" element={user ? <BlockedUsers /> : <Navigate to="/login" />} />

        <Route path="/admin/verifications" element={user && isAdmin(user) ? <AdminVerifications /> : <Navigate to="/" />} />
        <Route path="/admin/moderators" element={user && isAdmin(user) ? <AdminModerators /> : <Navigate to="/" />} />
      </Routes>
    </UserContext.Provider>
  );
}

export default App;