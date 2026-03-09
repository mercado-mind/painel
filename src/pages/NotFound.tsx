import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

const NotFound = () => {
  const navigate = useNavigate();

  useEffect(() => {
    // Redirect to login for any unknown routes
    navigate("/login", { replace: true });
  }, [navigate]);

  return null;
};

export default NotFound;
